"""Single-worker inference, persistent image evidence and model controls."""
import asyncio, json, os, platform, re, shutil, subprocess, sys, threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from functools import lru_cache
from typing import Literal
from pathlib import Path

import httpx
import psutil
from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel,Field
from . import catalog, privacy, perception as vision
import numpy as np

pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix="local-inference")
pending=0
running="Idle"
lock=threading.Lock()

def submit(name,fn,*args):
    global pending
    with lock:
        if pending>=16: raise HTTPException(429,"Inference queue busy. Retry shortly.")
        pending+=1
    def run():
        global running,pending
        running=name
        try:
            minimum={"Speech":350,"CLIP":230}.get(name,100)
            if psutil.virtual_memory().available < (minimum+128)*1024**2:
                # This worker owns both caches. Drop inactive models before
                # rejecting work, especially the file-backed CLIP tensors.
                if name!="CLIP": vision.clip.cache_clear()
                if name=="Speech": vision.net.cache_clear()
                if name=="Speech":
                    import gc, time
                    gc.collect()
                    for _ in range(12):
                        if psutil.virtual_memory().available>=minimum*1024**2: break
                        time.sleep(.15)
            if psutil.virtual_memory().available<minimum*1024**2:
                raise HTTPException(503,"Low free RAM. Close unused apps and retry.")
            return fn(*args)
        except (MemoryError,RuntimeError) as e:
            raise HTTPException(503,"Inference failed. Check RAM and model files.") from e
        except ValueError as e:
            raise HTTPException(422,str(e)) from e
        finally:
            with lock: pending-=1
            running="Idle"
    return pool.submit(run)

async def infer(*args):
    return await asyncio.shield(asyncio.wrap_future(submit(*args)))

@lru_cache(maxsize=1)
def hardware():
    cpu=platform.processor() or platform.machine()
    gpu="Unknown"
    if sys.platform=='win32':
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
            cpu=winreg.QueryValueEx(key,"ProcessorNameString")[0].strip()
        try:
            gpu=subprocess.check_output(["powershell.exe","-NoProfile","-NonInteractive","-Command",
                "(Get-CimInstance Win32_VideoController).Name"],creationflags=subprocess.CREATE_NO_WINDOW,timeout=10).decode(errors="replace").strip()
        except Exception: pass
    cuda=False
    if shutil.which("nvidia-smi"):
        try:
            cuda=bool(subprocess.check_output(["nvidia-smi","-L"],timeout=5).strip())
        except Exception: pass
    return dict(cpu=cpu,threads=os.cpu_count(),gpu=gpu,cuda=cuda,python=sys.version.split()[0],runtime=sys.executable)

def config():
    with core.db.connect() as c:
        return json.loads(privacy.unseal(c.exec_driver_sql("select value from options where name='privacy'").scalar() or '{}'))

def check_sensitive(name,body):
    terms=config().get("exclude",[])
    if any(term.casefold() in (name+"\n"+body).casefold() for term in terms if term.strip()):
        raise HTTPException(422,"Blocked by your sensitive content exclusions.")

def cleanup():
    days=config().get("days",0)
    if days:
        cutoff=(datetime.now()-timedelta(days=days)).isoformat(timespec="seconds")
        with core.db.begin() as c:
            count=c.exec_driver_sql("delete from memories where stamp<?",(cutoff,)).rowcount
            if count: core.log(c,f"Retention removed {count} memories")

class Options(BaseModel):
    approved:bool=False
    days:int=Field(ge=0,le=3650)
    exclude:list[str]=Field(max_length=50)
    preference:str=Field(max_length=300)
    mic:bool=False
    visual:bool=True

class Search(BaseModel):
    query:str=Field("",max_length=1000)
    similar:int|None=None
    day:str=""
    source:str=""
    start:str=""
    end:str=""

def when(query,day=""):
    if re.search(r"yesterday|innale|ഇന്നലെ",query,re.I):return str(date.today()-timedelta(days=1))
    if re.search(r"\btoday\b|ഇന്ന്",query,re.I):return str(date.today())
    return day

def vectorize(i):
    with core.db.connect() as c:
        data=c.exec_driver_sql("select data from memories where id=? and mime like 'image/%'",(i,)).scalar()
    if not data:return
    im=vision.image(data)
    detections=vision.detect(im) if catalog.ready("detector") else []
    vector=vision.clip().image(im).astype("<f4").tobytes() if catalog.ready("clip") else None
    with core.db.begin() as c:
        c.exec_driver_sql("""insert or replace into visuals(memory,embedding,objects)
           select id,?,? from memories where id=?""",(vector,json.dumps(detections),i))

def queue_image(i):
    if not config().get("visual",True):return
    def callback(f):
        if f.exception():
            with core.db.begin() as c: core.log(c,"Visual indexing failed. Retry in AI Models.")
    try:submit("CLIP",vectorize,i).add_done_callback(callback)
    except HTTPException:
        with core.db.begin() as c: core.log(c,"Visual queue full. Use Reindex in AI Models.")

def visual(a):
    if not catalog.ready("clip"): raise HTTPException(503,"Install CLIP under AI Models")
    day=when(a.query,a.day)
    with core.db.connect() as c:
        docs=core.rows(c,"""select id,stamp,objects,embedding from memories join visuals on memory=id
        where embedding is not null and stamp like ? and (?='' or source=?)
        and substr(stamp,12,5) between ? and ? order by stamp desc,id desc""",
        day+'%',a.source,a.source,a.start or '00:00',a.end or '23:59')
        if a.similar:
            raw=c.exec_driver_sql("select embedding from visuals where memory=?",(a.similar,)).scalar()
            if not raw:raise HTTPException(409,"Image not indexed. Use Reindex in AI Models.")
            v=np.frombuffer(raw,'<f4')
        elif not a.query.strip(): raise HTTPException(422,"Enter an image description")
        else:
            terms=re.sub(r"\b(where did i last see|my|show|find|images containing|yesterday|innale|njan|save|cheytha|kandupidikku|previous)\b"," ",a.query.lower())
            v=vision.clip().text(" ".join(terms.split()) or a.query)
    out=[]
    for doc in docs:
        if a.similar==doc["id"]:continue
        score=float(v@np.frombuffer(doc["embedding"],'<f4'))
        labels=[o["label"] for o in json.loads(doc["objects"])]
        hit=not a.similar and any(re.search(r"\b"+re.escape(label)+r"s?\b",a.query,re.I) for label in labels)
        if hit or score>=(.67 if a.similar else .215):
            out.append(dict(id=doc["id"],score=round(score,3),objects=labels,hit=hit))
    if not re.search("last|latest",a.query,re.I):
        out.sort(key=lambda r:r["score"]+(.025 if r["hit"] else 0),reverse=True)
    return out[:24]

async def downloads(group):
    try:
        if group in catalog.CHAT:
            async with httpx.AsyncClient(trust_env=False,timeout=300) as client:
                async with client.stream("POST",core.ollama+"pull",json={"model":group,"stream":True}) as res:
                    res.raise_for_status()
                    async for line in res.aiter_lines():
                        status=json.loads(line)
                        if "error" in status: raise ValueError()
                        yield line+"\n"
            if not any(m["name"]==group for m in await core.models() or []):raise ValueError()
        else:
            from starlette.concurrency import iterate_in_threadpool
            async for status in iterate_in_threadpool(catalog.install(group)):
                yield json.dumps(status)+"\n"
        yield '{"done":true}\n'
    except Exception:
        yield '{"error":"Install failed. Check connection, disk space and model service."}\n'

def attach(m):
    global core
    core=m
    app=m.app
    with m.db.begin() as c:
        c.connection.executescript("""
        create table if not exists visuals(memory integer primary key,embedding blob,objects text);
        create table if not exists options(name text primary key,value text);
        create index if not exists captured on memories(stamp);
        create trigger if not exists purge_visual after delete on memories begin
          delete from visuals where memory=old.id;
        end;
        pragma user_version=3;
        """)
    @app.get("/api/hardware")
    def info():
        memory=psutil.virtual_memory()
        with m.db.connect() as c:
            indexed=c.exec_driver_sql("select count(embedding) from visuals").scalar()
        return dict(**hardware(),available=memory.available,total=memory.total,cpuUse=psutil.cpu_percent(interval=.12),disk=shutil.disk_usage(m.root).free,
            installed={g:catalog.ready(g) for g in catalog.FILES},queue=pending,action=running,indexed=indexed,
            recommendation="qwen2.5:0.5b" if memory.total<10*1024**3 or memory.available<3*1024**3 else "qwen2.5:1.5b",
            ocr=vision.languages(),prefs=config())

    @app.post("/api/install/{group}")
    def install(group:str,approved:bool=False):
        if not approved:raise HTTPException(403,"Confirm model download")
        if group not in {*catalog.FILES,*catalog.CHAT}:raise HTTPException(422,"Unknown model")
        return StreamingResponse(downloads(group),media_type="application/x-ndjson")

    @app.post("/api/preferences")
    def preferences(opts:Options):
        if not opts.approved: raise HTTPException(403)
        with m.db.begin() as c:
            c.exec_driver_sql("insert or replace into options values('privacy',?)",(privacy.seal(opts.model_dump_json(exclude={'approved'})),))
            m.log(c,"Updated privacy and assistant preferences")
        cleanup()
        return config()

    @app.post("/api/vision")
    async def detect(req:Request):
        if not catalog.ready("detector"):raise HTTPException(503,"Install NanoDet under AI Models")
        data=await req.body()
        if len(data)>3_000_000: raise HTTPException(413)
        return await infer("Vision",lambda:vision.detect(vision.image(data)))

    @app.post("/api/voice")
    async def speech(req:Request,language:Literal["ml","en",""]=""):
        if not config().get("mic"): raise HTTPException(403,"Enable microphone in Settings first")
        data=await req.body()
        if not data or len(data)>5_000_000:raise HTTPException(422,"Choose a short recording")
        return await infer("Speech",vision.transcribe,data,language)

    @app.post("/api/visual")
    async def search(a:Search):
        return await infer("CLIP",visual,a)

    @app.post("/api/reindex")
    async def reindex(req:Request,approved:bool=False):
        if not approved:raise HTTPException(403)
        with m.db.connect() as c:
            ids=c.exec_driver_sql("select id from memories where mime like 'image/%'").scalars().all()
        for i in ids:
            if await req.is_disconnected():break
            await infer("CLIP",vectorize,i)
        return len(ids)
