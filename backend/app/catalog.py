"""Fixed, local-only model catalog. No imports trigger downloads."""
import hashlib
import os
import shutil
import threading
from pathlib import Path
import httpx

BASE = Path(os.getenv("LOCALAPPDATA", Path.home())) / "Nexora" / "models"
CACHE = Path(os.getenv("HF_HOME", Path.home()/".cache/huggingface")) / "hub/models--openai--clip-vit-base-patch32/snapshots"
HF = 'https://huggingface.co/'
WHISPER = HF+'Systran/faster-whisper-tiny/resolve/d90ca5fe260221311c53c58e660288d3deb8d356/'
TESS="https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/"
FILES = {
 'ocr':[("eng.traineddata",TESS+"eng.traineddata",4113088,"7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"),
        ("mal.traineddata",TESS+"mal.traineddata",5275996,"bd05cbf1b197e7810d2903419aedb06f9ef77bfedf50b358673c1d18d707cdb4")],
 'detector': [('nanodet.onnx','https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/object_detection_nanodet/object_detection_nanodet_2022nov.onnx',3800954,'4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186')],
 'voice': [(name,WHISPER+name,size,digest) for name,size,digest in [
 ('config.json',2249,''),('tokenizer.json',2203239,''),('vocabulary.txt',459861,''),
 ('model.bin',75538270,'dcb76c6586fc06cbdac6dd21f14cfd129cc4cdd9dce19bf4ffa62e59cbe6e6d1')]],
 'clip': [('tokenizer.json',HF+'openai/clip-vit-base-patch32/resolve/3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268/tokenizer.json',2224041,'b556ac8c99757ffb677208af34bc8c6721572114111a6e0aaf5fa69ff0b8d842'),
 ('model.safetensors',HF+'openai/clip-vit-base-patch32/resolve/c237dc49a33fc61debc9276459120b7eac67e7ef/model.safetensors',605157884,'99d28a652e6ec46629ab7047a0ac82c69b1fe11e0ce672c43af65d3a9a3fc05d')]
}
CHAT = {'qwen2.5:0.5b':400_000_000,'qwen2.5:1.5b':1_100_000_000}
LOCK=threading.Lock()

def resolve(group,name):
    path=BASE/group/name
    if group=='clip' and not path.exists():
        rev="c237dc49a33fc61debc9276459120b7eac67e7ef" if name.endswith('safetensors') else "3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268"
        cached=CACHE/rev/name
        if cached.exists():
            return cached
    return path

def ready(group):
    for name,_,size,_ in FILES[group]:
        p=resolve(group,name)
        if not p.is_file() or (size and p.stat().st_size!=size):
            return False
    return True

def install(group):
    folder=BASE/group
    folder.mkdir(exist_ok=True,parents=True)
    with LOCK, httpx.Client(follow_redirects=True,timeout=90) as client:
        for name,url,size,digest in FILES[group]:
            target=resolve(group,name)
            if target.is_file() and (not size or target.stat().st_size==size):
                with target.open('rb') as f:
                    if not digest or hashlib.file_digest(f,'sha256').hexdigest()==digest:
                        continue
            if shutil.disk_usage(folder).free < size+100_000_000:
                raise ValueError('Disk space low')
            temp=folder/(name+'.partial')
            h=hashlib.sha256()
            with client.stream("GET",url) as r:
                r.raise_for_status()
                total=size or int(r.headers.get("content-length",0))
                count=0
                with temp.open("wb") as f:
                    for chunk in r.iter_bytes(262144):
                        count+=len(chunk)
                        if count>(size or 10_000_000):
                            raise ValueError('Unexpected size')
                        f.write(chunk)
                        h.update(chunk)
                        yield dict(file=name,completed=count,total=total)
            if (size and count!=size) or (digest and h.hexdigest()!=digest):
                raise ValueError('Integrity check failed')
            temp.replace(folder/name)

if __name__=='__main__':
    import sys
    for group in sys.argv[1:]:
        for status in install(group):
            if status['completed']==status['total']: print(status,flush=True)
        print(group,ready(group),flush=True)
