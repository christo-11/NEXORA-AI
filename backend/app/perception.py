import asyncio
import io
import os
import threading
import time
from functools import lru_cache
import cv2
import numpy as np
import psutil
from PIL import Image,ImageOps
from . import catalog
from .clip_cpu import Clip

cv2.setNumThreads(2)
# COCO category order for the NanoDet Plus export from OpenCV Zoo.
CLASSES="person|bicycle|car|motorcycle|airplane|bus|train|truck|boat|traffic light|fire hydrant|stop sign|parking meter|bench|bird|cat|dog|horse|sheep|cow|elephant|bear|zebra|giraffe|backpack|umbrella|handbag|tie|suitcase|frisbee|skis|snowboard|sports ball|kite|baseball bat|baseball glove|skateboard|surfboard|tennis racket|bottle|wine glass|cup|fork|knife|spoon|bowl|banana|apple|sandwich|orange|broccoli|carrot|hot dog|pizza|donut|cake|chair|couch|potted plant|bed|dining table|toilet|tv|laptop|mouse|remote|keyboard|cell phone|microwave|oven|toaster|sink|refrigerator|book|clock|vase|scissors|teddy bear|hair drier|toothbrush".split("|")

def image(data):
    im=Image.open(io.BytesIO(data))
    if im.width*im.height>25_000_000: raise ValueError("Image too large")
    return ImageOps.exif_transpose(im).convert("RGB")

@lru_cache(maxsize=1)
def net():
    return cv2.dnn.readNetFromONNX(str(catalog.resolve("detector","nanodet.onnx")))

def detect(im,threshold=.36):
    w,h=im.size
    ratio=416/max(w,h)
    scaled=im.resize((max(1,round(w*ratio)),max(1,round(h*ratio))))
    offset=np.array([(416-scaled.width)//2,(416-scaled.height)//2])
    frame=Image.new("RGB",(416,416))
    frame.paste(scaled,tuple(offset))
    x=np.asarray(frame,np.float32).copy()
    x-=[103.53,116.28,123.675]
    x/=[57.375,57.12,58.395]
    model=net()
    model.setInput(x.transpose(2,0,1)[None])
    outputs=model.forward(model.getUnconnectedOutLayersNames())
    tensors={(a.shape[-2],a.shape[-1]):a.reshape(-1,a.shape[-1]) for a in outputs}
    labels,scores,boxes=[],[],[]
    for stride in [8,16,32,64]:
        side=416//stride
        if (side**2,80) not in tensors: continue
        cls=tensors[side**2,80]
        keep=np.flatnonzero(cls.max(1)>threshold)
        if not len(keep): continue
        reg=tensors[side**2,32][keep].reshape(-1,4,8)
        prob=np.exp(reg-reg.max(2,keepdims=True))
        distances=(prob/prob.sum(2,keepdims=True))@np.arange(8)*stride
        centers=np.stack((keep%side,keep//side),axis=1)*stride+(stride-1)/2
        low=np.clip((centers-distances[:,:2]-offset)/ratio,0,[w,h])
        high=np.clip((centers+distances[:,2:]-offset)/ratio,0,[w,h])
        boxes.extend(np.column_stack((low,high-low)).tolist())
        scores.extend(cls[keep].max(1).tolist())
        labels.extend(cls[keep].argmax(1).tolist())
    if not boxes: return []
    hits=cv2.dnn.NMSBoxes(boxes,scores,threshold,.5)
    return [dict(label=CLASSES[labels[i]],score=round(scores[i],4),box=(np.array(boxes[i])/[w,h,w,h]).tolist()) for i in hits[:50] if min(boxes[i][2:])>0]

@lru_cache(maxsize=1)
def clip():
    return Clip()

def transcribe(data,language):
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    if not catalog.ready('voice'): raise ValueError("Install Whisper Tiny under AI Models")
    audio=decode_audio(io.BytesIO(data),sampling_rate=16000)
    if len(audio)>16000*65: raise ValueError("Recording exceeds one minute")
    def recognize(device):
        model=WhisperModel(str(catalog.BASE/"voice"),device=device,cpu_threads=3,compute_type="int8" if device=="cpu" else "float16",local_files_only=True)
        segments,info=model.transcribe(audio,language=language or None,beam_size=2,vad_filter=True)
        return dict(text=" ".join(s.text.strip() for s in segments),language=info.language,device=device)
    import ctranslate2
    if ctranslate2.get_cuda_device_count()>0:
        try:return recognize("cuda")
        except RuntimeError:pass
    return recognize("cpu")

@lru_cache
def languages():
    try:
        from winrt.windows.media.ocr import OcrEngine
        return [lang.language_tag for lang in OcrEngine.available_recognizer_languages]
    except Exception:
        return []

async def windows_ocr(im):
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.globalization import Language
    from winrt.windows.graphics.imaging import BitmapDecoder
    from winrt.windows.storage.streams import InMemoryRandomAccessStream, DataWriter
    engine=OcrEngine.try_create_from_language(Language(languages()[0]))
    img=im.copy()
    img.thumbnail((3000,3000))
    buf=io.BytesIO()
    img.save(buf,format="PNG")
    stream=InMemoryRandomAccessStream()
    writer=DataWriter(stream)
    writer.write_bytes(buf.getvalue())
    await writer.store_async()
    writer.detach_stream()
    stream.seek(0)
    decoder=await BitmapDecoder.create_async(stream)
    bitmap=await decoder.get_software_bitmap_async()
    result=await engine.recognize_async(bitmap)
    return "\n".join(line.text for line in result.lines)

def ocr(im):
    if catalog.ready("ocr"):
        from tesserocr import PyTessBaseAPI
        thumb=im.copy()
        thumb.thumbnail((2600,2600))
        with PyTessBaseAPI(path=str(catalog.BASE/"ocr"),lang="eng+mal") as api:
            api.SetImage(thumb)
            return api.GetUTF8Text().strip()
    return asyncio.run(windows_ocr(im)) if languages() else ""

def wireframe(data):
    """Trace large closed shapes and horizontal strokes into editable geometry."""
    im=image(data)
    im.thumbnail((1400,1400))
    w,h=im.size
    gray=np.array(im.convert('L'))
    binary=cv2.threshold(cv2.GaussianBlur(gray,(3,3),0),0,255,cv2.THRESH_OTSU|cv2.THRESH_BINARY_INV)[1]
    if binary.mean()>128: binary=255-binary
    k=max(3,round(min(w,h)*.009))
    closed=cv2.morphologyEx(binary,cv2.MORPH_CLOSE,np.ones((k,k),np.uint8))
    contours,_=cv2.findContours(closed,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)
    shapes=[]
    for contour in sorted(contours,key=cv2.contourArea,reverse=True)[:500]:
        x,y,a,b=cv2.boundingRect(contour)
        if a<.042*w or a*b<.00065*w*h or a*b>.97*w*h: continue
        if b<.025*h and a>b*4: kind='line'
        elif cv2.contourArea(contour)<.45*a*b: continue
        else:
            polygon=cv2.approxPolyDP(contour,.025*cv2.arcLength(contour,True),True)
            kind='ellipse' if len(polygon)>6 and .65<a/b<1.45 else 'rect'
        if any(abs(s['x']-x)+abs(s['y']-y)+abs(a-s['w'])+abs(b-s['h'])<max(22,k*6) for s in shapes): continue
        shapes.append(dict(x=x,y=y,w=a,h=b,kind=kind,label=""))
        if len(shapes)>=100:break
    if not shapes: raise ValueError("No clear regions. Try a high-contrast sketch with closed boxes.")
    return dict(width=w,height=h,shapes=shapes)
