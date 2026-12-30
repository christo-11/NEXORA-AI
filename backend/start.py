import socket, subprocess, os, webbrowser
from pathlib import Path
import uvicorn
from app.main import app,host,bootstrap

if __name__=="__main__":
    sock=socket.socket()
    sock.bind(("127.0.0.1",8765))
    sock.listen(128)
    url="http://"+host+"/#"+bootstrap
    if os.getenv("NEXORA_TEST")=="1" or os.getenv("NEXORA_NATIVE")=="1":
        print(url,flush=True)
    else:
        edge=Path(os.getenv("ProgramFiles(x86)","."))/"Microsoft/Edge/Application/msedge.exe"
        if edge.exists():
            subprocess.Popen([str(edge),"--app="+url])
        else:
            webbrowser.open(url)
    uvicorn.Server(uvicorn.Config(app,access_log=False)).run(sockets=[sock])
