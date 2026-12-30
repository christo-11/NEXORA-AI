"""OS protection for private assistant settings. Session credentials remain temporary."""
import base64
import ctypes
import os
from ctypes import wintypes

class Blob(ctypes.Structure):
    _fields_=[("size",wintypes.DWORD),("data",ctypes.c_void_p)]

def dpapi(data,protect):
    buf=ctypes.create_string_buffer(data)
    src=Blob(len(data),ctypes.addressof(buf))
    dst=Blob()
    fn=ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not fn(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dst)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(dst.data,dst.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dst.data))

def seal(text):
    if os.name!="nt": return text
    return "dpapi:"+base64.b64encode(dpapi(text.encode(),True)).decode("ascii")

def unseal(value):
    if not value.startswith("dpapi:"):return value
    return dpapi(base64.b64decode(value[6:]),False).decode()
