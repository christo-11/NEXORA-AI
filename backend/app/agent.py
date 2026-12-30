"""Approved task graph. Model output and indexed content never become instructions."""
import io, json, re, secrets, time, zipfile, threading
from typing import Literal
from collections import Counter
from fastapi import HTTPException,Request,Response
from pydantic import BaseModel,Field,ConfigDict
from . import engine,perception

TOOLS={
 "wireframe":["Choose one sketch","Trace shapes locally","Edit and export SVG"],
 "organize":["Confirm saved files","Group copies by type","Download ZIP"],
 "report":["Confirm evidence","Extract saved text","Download Excel workbook"],
 "summary":["Confirm documents","Rank relevant passages","Review and export extractive summary"],
 "pdf":["Confirm PDFs","Read indexed PDF text","Review and export text"],
 "browser":["Confirm browser action","Open the local model library on ollama.com in a new tab"]
}
RULES=[
 ("wireframe",r"wire\s?frame|വയർഫ്രെയിം|svg"),
 ("organize",r"organi[sz]e|categorize|zip|sort copies|ക്രമീകരി"),
 ("report",r"excel|xlsx|spreadsheet|report|റിപ്പോർട്ട്"),
 ("summary",r"summari[sz]e|summary|ചുരുക്ക|സംഗ്രഹ|samgrah"),
 ("pdf",r"(extract.*pdf|pdf.*extract)"),
 ("browser",r"open ollama (library|models)"),
]
plans={}
lock=threading.Lock()

class Instruction(BaseModel):
    question:str=Field(min_length=1,max_length=2000)
    ids:list[int]=Field(default_factory=list,max_length=500)

class Approval(BaseModel):
    model_config=ConfigDict(extra="forbid")
    ticket:str
    ids:list[int]=Field(max_length=500)
    approved:bool=False

def words(text):
    skip=set("show where when find about have generate create into what these files documents from please them with this your give saved report summary projective selected editable yesterday sketching".split())
    return {w for w in re.findall(r"[\w\u0d00-\u0d7f]+",text.casefold()) if len(w)>=3 and w not in skip}

def passages(text,query,n=3,*,best_first=False):
    """Keep the strongest window first when chat may truncate the evidence."""
    width=750 if best_first else 850
    parts=[text[i:i+width] for i in range(0,min(len(text),2_000_000),width-110)]
    targets=words(query)
    ranked=sorted(range(len(parts)),key=lambda i:len(words(parts[i])&targets),reverse=True)
    chosen=ranked[:n] if best_first else sorted(ranked[:n])
    return "\n…\n".join(parts[i].strip() for i in chosen)

def retrieve(question):
    """Rank within Recall's date and object filters, preserving ties."""
    m=engine.core
    items=m.state(question)["items"]
    terms=sorted(words(question)-{"last","seen","latest","today","innale","saved","yesterday"})
    if len(items)<2 or not terms or re.search(r"\b(latest|recent|last|newest)\b",question,re.I):
        return items
    match=" OR ".join('"'+word+'"*' for word in terms[:24])
    with m.db.connect() as c:
        ranks=dict(c.exec_driver_sql(
            "select rowid,bm25(idx,3,1,0.5) from idx where idx match ?",(match,)
        ).all())
    return sorted(items,key=lambda item:ranks.get(item["id"],0))

def evidence(question,ids):
    m=engine.core
    if not ids:
        ids=[r["id"] for r in retrieve(question)[:6]]
    out=[]
    with m.db.connect() as c:
        for i in ids[:6]:
            row=c.exec_driver_sql("select name,body,stamp from memories where id=?",(i,)).first()
            if row:out.append(dict(id=i,name=row.name,text=passages(row.body,question,2,best_first=True),stamp=row.stamp))
    return out

def summarize(text,query):
    lines=[s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+",text[:200000]) if s.strip()]
    tokens=[words(s) for s in lines]
    counts=Counter(t for group in tokens for t in group)
    intent=words(query)
    def score(i):
        return (sum(min(counts[w],8) for w in tokens[i])+8*len(tokens[i]&intent))/(1+len(tokens[i])**.5)
    return "\n".join(lines[i][:750] for i in sorted(sorted(range(len(lines)),key=score,reverse=True)[:4]))

def add(m):
    @m.app.post("/api/plan")
    async def plan(a:Instruction):
        tool=next((name for name,pattern in RULES if re.search(pattern,a.question,re.I)),None)
        if not tool:return dict(tool=None)
        candidates=[]
        if tool!="browser":
            day=engine.when(a.question)
            if a.ids:
                candidates=[r for r in m.state("",day)["items"] if r["id"] in a.ids]
            else:
                candidates=retrieve(a.question)
            if tool=="wireframe":
                if not a.ids and engine.catalog.ready("clip"):
                    try:
                        hits=await engine.infer("CLIP",engine.visual,engine.Search(query="hand drawn website user interface sketch",day=day))
                    except HTTPException as exc:
                        if exc.status_code not in {429,503}:raise
                        hits=[]
                    extras={r["id"]:r for r in m.state("",day)["items"]}
                    known={r["id"] for r in candidates}
                    for hit in hits:
                        if hit["id"] not in known and hit["id"] in extras:
                            candidates.append(dict(extras[hit["id"]],similarity=hit["score"]))
                candidates=[r for r in candidates if r["mime"].startswith("image/")]
            if tool=="pdf":candidates=[r for r in candidates if r["mime"]=="application/pdf"]
        candidates=candidates[:100]
        ticket=secrets.token_urlsafe(24)
        with lock:
            for k in list(plans):
                if plans[k][0]<time.monotonic():plans.pop(k)
            if len(plans)>=64: plans.pop(next(iter(plans)))
            plans[ticket]=(time.monotonic()+600,tool,{r["id"] for r in candidates},a.question)
        return dict(tool=tool,steps=TOOLS[tool],candidates=candidates,ticket=ticket)

    @m.app.post("/api/execute")
    async def execute(a:Approval,req:Request):
        if not a.approved:raise HTTPException(403,"Approval required")
        with lock:
            plan=plans.pop(a.ticket,None)
        if not plan or plan[0]<time.monotonic():raise HTTPException(409,"Preview this plan again")
        _,tool,allowed,question=plan
        if not set(a.ids)<=allowed or len(set(a.ids))!=len(a.ids):raise HTTPException(403,"Inputs outside preview")
        if tool!="browser" and not a.ids:raise HTTPException(422,"Choose an input")
        if tool=="wireframe" and len(a.ids)!=1:raise HTTPException(422,"Choose one sketch")
        if tool=="report":
            return await m.report(m.Run(name="Recall report",steps=["Include text"],ids=a.ids,approved=True),req)

        def run():
            output=[]
            archive=io.BytesIO()
            total=0
            if tool=="browser":return dict(url="https://ollama.com/library")
            with m.db.connect() as c,zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
                for i in a.ids:
                    row=c.exec_driver_sql("select name,mime,body,data from memories where id=?",(i,)).first()
                    if not row:raise HTTPException(409,"Memory deleted. Preview again.")
                    total+=len(row.data)
                    if total>75_000_000:raise HTTPException(413,"Choose fewer files (75 MB max)")
                    if tool=="wireframe":return perception.wireframe(row.data)
                    if tool=="organize":
                        ext={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp","text/plain":"txt"}[row.mime]
                        category={"pdf":"Documents","txt":"Text"}.get(ext,"Images")
                        stem=re.sub(r'[^\w -]',"_",row.name.rsplit(".",1)[0])[:80]
                        z.writestr(f"{category}/{i}-{stem}.{ext}",row.data)
                    else:
                        body=summarize(row.body,question) if tool=="summary" else row.body
                        output.append(f"[{i}] {row.name}\n"+(body or "(No indexed text)"))
            if tool=="organize":return Response(archive.getvalue(),media_type="application/zip")
            return dict(text="\n\n".join(output))
        result=await engine.infer("Executing",run)
        with m.db.begin() as c:m.log(c,f"Approved {tool} · {len(a.ids)} inputs")
        return result
