import os,tempfile,io
os.environ["NEXORA_HOME"]=tempfile.mkdtemp()
from app import main as m
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from openpyxl import load_workbook

def test_roundtrip():
    client=TestClient(m.app,base_url="http://"+m.host)
    assert client.get("/api/state").status_code==401
    client.headers["authorization"]="Bearer "+m.token
    assert client.get("/api/state",headers={"origin":"https://example.org"}).status_code==403
    def upload(name,data):
        return client.post("/api/import",params={"name":name},content=data)
    b=io.BytesIO()
    m.Image.new("RGB",(20,20)).save(b,"PNG")
    assert upload("green.png",b.getvalue()).is_success
    assert upload("green.png",b.getvalue()).status_code==409
    b=io.BytesIO()
    p=PdfWriter()
    p.add_blank_page(100,100)
    p.write(b)
    assert upload("invoice.pdf",b.getvalue()).is_success
    i=upload("=1.txt","design മലയാളം".encode()).json()["id"]
    m.db.dispose()
    assert len(client.get("/api/state").json()["items"])==3
    for q in ["find my design","മലയാളം"]:
        assert client.get("/api/state",params={"q":q}).json()["items"][0]["id"]==i
    f=dict(name="test",steps=["Include text"])
    assert client.post("/api/flow",json=f).is_success
    f.update(ids=[i])
    assert client.post("/api/report",json=f).status_code==403
    resp=client.post("/api/report",json=dict(**f,approved=True))
    sheet=load_workbook(io.BytesIO(resp.content)).active
    assert sheet["A2"].data_type=="s" and sheet["E2"].value=="design മലയാളം"
    assert client.delete(f"/api/item/{i}?approved=true").is_success
    assert not client.get("/api/state?q=design").json()["items"]
    assert client.get(f"/api/item/{i}").status_code==404

def test_vectors(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    async def models():
        return [{"name":"test-embed"}]
    async def post(self,url,json):
        return SimpleNamespace(raise_for_status=lambda:SimpleNamespace(json=lambda:{"embeddings":[[1,0] if "apple" in json["input"] else [0,1]]}))
    async def disconnected():
        return False
    monkeypatch.setattr(m,"models",models)
    monkeypatch.setattr(m.httpx.AsyncClient,"post",post)
    i=m.save(b"apple","apple.txt","File")["id"]
    def rank():
        return asyncio.run(m.semantic(m.Semantic(q="apple",model="test-embed"),SimpleNamespace(is_disconnected=disconnected)))
    assert rank()[0]==i
    def count():
        with m.db.connect() as c:
            return c.exec_driver_sql("select count(*) from vectors where memory=?",(i,)).scalar()
    assert count()==1
    m.update(i,"pear",False,"pear")
    assert count()==0
    rank()
    assert count()==1
    m.remove(i,True)
    assert count()==0

