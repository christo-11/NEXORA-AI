"""Bundle CPython, pinned venv packages and built web assets. No user data or weights."""
import shutil
import sys
from pathlib import Path

root=Path(__file__).resolve().parents[1]
out=root/".native-runtime"
runtime=out/"python"
base=Path(sys.base_prefix)
if sys.version_info[:2]!=(3,11) or sys.platform!="win32" or Path(sys.prefix).resolve()!=(root/".venv").resolve():
    raise SystemExit("Use this workspace's Python 3.11 virtual environment on Windows")

def incremental(src,dst):
    s=Path(src).stat()
    d=Path(dst)
    if not d.exists() or d.stat().st_size!=s.st_size or d.stat().st_mtime_ns!=s.st_mtime_ns:
        shutil.copy2(src,dst)
    return dst

def copytree(src,dest,extra=()):
    shutil.copytree(src,dest,dirs_exist_ok=True,copy_function=incremental,ignore=shutil.ignore_patterns(
        "*.pdb","__pycache__","*.pyc","*.db","*.log",*extra))

runtime.mkdir(parents=True,exist_ok=True)
for pattern in ("python.exe","*.dll","LICENSE.txt"):
    for f in base.glob(pattern):
        shutil.copy2(f,runtime/f.name)
copytree(base/"DLLs",runtime/"DLLs",("*.ico","*.lib"))
copytree(base/"Lib",runtime/"Lib",("site-packages","test","tests","ensurepip","idlelib","tkinter","turtledemo"))
copytree(root/".venv/Lib/site-packages",runtime/"Lib/site-packages",("pip","pip-*.dist-info","_pytest","pytest","tests"))
(runtime/"python311._pth").write_text("Lib\nDLLs\nLib/site-packages\n../backend\nimport site\n")
copytree(root/"backend/app",out/"backend/app")
shutil.copy2(root/"backend/start.py",out/"backend/start.py")
copytree(root/"frontend/dist",out/"frontend/dist")
print("Staged local runtime",out)
