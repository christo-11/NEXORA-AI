"""Read-only, memory mapped CLIP ViT-B/32 forward pass for low RAM CPUs."""
import json
import os
os.environ["OPENBLAS_NUM_THREADS"]="2"
import numpy as np
from PIL import Image, ImageOps
from tokenizers import Tokenizer
from .catalog import resolve

class Clip:
    def __init__(self):
        path=resolve("clip","model.safetensors")
        self.tok=Tokenizer.from_file(str(resolve("clip","tokenizer.json")))
        self.tok.enable_truncation(max_length=77)
        with path.open("rb") as f:
            header=int.from_bytes(f.read(8),"little")
            if not 0<header<1_000_000: raise ValueError("Invalid CLIP file")
            tensors=json.loads(f.read(header))
        mapping=np.memmap(path,mode="r",dtype=np.uint8)
        self.w={name:np.ndarray(meta["shape"],dtype="<f4",buffer=mapping,
                   offset=header+8+meta["data_offsets"][0])
                for name,meta in tensors.items() if meta.get("dtype")=="F32"}

    def norm(self,x,key):
        centered=x-x.mean(-1,keepdims=True)
        normalized=centered/np.sqrt((centered**2).mean(-1,keepdims=True)+1e-5)
        return normalized*self.w[key+".weight"]+self.w[key+".bias"]

    def linear(self,x,key):
        return x@self.w[key+".weight"].T+self.w[key+".bias"]

    def encode(self,x,vision):
        prefix="vision_model." if vision else "text_model."
        length=len(x)
        x=x+self.w[prefix+"embeddings.position_embedding.weight"][:length]
        if vision: x=self.norm(x,prefix+"pre_layrnorm")
        for i in range(12):
            key=prefix+f"encoder.layers.{i}."
            h=self.norm(x,key+"layer_norm1")
            q,k,v=[self.linear(h,key+"self_attn."+n+"_proj").reshape(length,-1,64).transpose(1,0,2) for n in "qkv"]
            scores=(q@k.transpose(0,2,1))/8
            if not vision: scores[:,*np.triu_indices(length,1)]=-np.inf
            weights=np.exp(scores-scores.max(-1,keepdims=True))
            context=(weights/weights.sum(-1,keepdims=True)@v).transpose(1,0,2).reshape(length,-1)
            x=x+self.linear(context,key+"self_attn.out_proj")
            h=self.linear(self.norm(x,key+"layer_norm2"),key+"mlp.fc1")
            x=x+self.linear(h/(1+np.exp(np.clip(-1.702*h,-80,80))),key+"mlp.fc2")
        if vision:
            out=self.w["visual_projection.weight"]@self.norm(x[0],prefix+"post_layernorm")
        else:
            out=self.w["text_projection.weight"]@self.norm(x[-1],prefix+"final_layer_norm")
        return out/np.linalg.norm(out)

    def image(self,im):
        crop=ImageOps.fit(im.convert("RGB"),(224,224),Image.Resampling.BICUBIC)
        x=np.asarray(crop,dtype=np.float32)/255
        x-=np.array([.48145466,.4578275,.40821073],np.float32)
        x/=np.array([.26862954,.26130258,.27577711],np.float32)
        patches=x.reshape(7,32,7,32,3).transpose(0,2,4,1,3).reshape(49,-1)
        embed=patches@self.w["vision_model.embeddings.patch_embedding.weight"].reshape(768,-1).T
        return self.encode(np.vstack((self.w["vision_model.embeddings.class_embedding"],embed)),True)

    def text(self,query):
        ids=self.tok.encode(query.strip().lower()).ids
        return self.encode(self.w["text_model.embeddings.token_embedding.weight"][ids],False)
