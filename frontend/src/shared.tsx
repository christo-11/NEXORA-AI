import { useEffect as effect, useState as state } from "react";
const launch = location.hash.slice(1);
history.replaceState(null, "", "/");
let credential: Promise<string> | undefined;
function session() {
  return (credential ??= (async () => {
    if (!launch) return sessionStorage.keyN || "";
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { authorization: "Launch " + launch },
    });
    if (!res.ok) throw Error("Session expired. Restart Nexora.");
    const data = await res.json();
    sessionStorage.keyN = data.token;
    return data.token as string;
  })());
}
type Memory = {
  id: number;
  name: string;
  excerpt: string;
  source: string;
  stamp: string;
  pinned: number;
  objects?: string;
  similarity?: number;
  mime: string;
  bytes: number;
};
const bytes = (n: number) =>
  n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB";
const date = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const params = (obj: Record<string, string>) =>
  new URLSearchParams(obj).toString();
async function api(
  path: string,
  method = "GET",
  body?: any,
  signal?: AbortSignal,
) {
  const blob = body instanceof Blob;
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      authorization: "Bearer " + (await session()),
      ...(blob ? {} : { "Content-Type": "application/json" }),
    },
    body: blob ? body : JSON.stringify(body),
    signal,
  });
  if (!r.ok) {
    let msg = (await r.json().catch(() => ({}))).detail;
    throw Error(
      r.status === 401
        ? "Session expired. Reopen Nexora from the launcher."
        : typeof msg === "string"
          ? msg
          : "Request failed (" + r.status + "). Check your input.",
    );
  }
  return r;
}
function download(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function Photo({ id, full = false }: { id: number; full?: boolean }) {
  const [src, set] = state("");
  effect(() => {
    let url = "",
      active = true;
    api("item/" + id + "?part=" + (full ? "data" : "thumb"))
      .then((r) => r.blob())
      .then((b) => {
        if (active) set((url = URL.createObjectURL(b)));
      })
      .catch(() => {});
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [id, full]);
  return src ? <img alt="" src={src} /> : <span>Loading…</span>;
}

export { api, download, Photo, bytes, date, params, type Memory };
