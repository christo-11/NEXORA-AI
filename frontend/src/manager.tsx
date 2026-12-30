import { useState, useEffect } from "react";
import { api, bytes } from "./shared";
import { Download, ShieldCheck, RefreshCw } from "lucide-react";
type Prefs = {
  days: number;
  mic: boolean;
  visual: boolean;
  preference: string;
  exclude: string[];
};
export type Hardware = {
  cpu: string;
  threads: number;
  gpu: string;
  cuda: boolean;
  python: string;
  runtime: string;
  available: number;
  total: number;
  disk: number;
  cpuUse: number;
  queue: number;
  action: string;
  installed: Record<string, boolean>;
  ocr: string[];
  indexed: number;
  recommendation: string;
  prefs: Prefs;
};
const choices = [
  ["ocr", "Tesseract", "9.4 MB", "English and Malayalam image text"],
  ["detector", "NanoDet Plus", "3.8 MB", "Live Vision · 80 object classes"],
  ["clip", "CLIP ViT-B/32", "608 MB", "Image and text similarity"],
  ["voice", "Whisper Tiny", "78 MB", "Local multilingual transcription"],
  ["qwen2.5:0.5b", "Qwen 2.5 · 0.5B", "397 MB", "Lightweight Ollama chat"],
  [
    "qwen2.5:1.5b",
    "Qwen 2.5 · 1.5B",
    "~1 GB",
    "Ollama chat · higher memory use",
  ],
];
export function Manager({
  hw,
  models,
  reload,
  work,
  busy,
}: {
  hw: Hardware;
  models: { name: string; size: number }[] | null;
  reload: () => void;
  work: (action: string, fn: (signal: AbortSignal) => Promise<void>) => void;
  busy: boolean;
}) {
  const [progress, set] = useState("");
  function install(id: string, size: string) {
    if (
      !confirm(
        "Download " +
          id +
          " (" +
          size +
          ") to this computer? This connects to the model provider.",
      )
    )
      return;
    work("Downloading " + id, async (signal) => {
      let done = false;
      set("Starting…");
      try {
        const r = await api(
          "install/" + id + "?approved=true",
          "POST",
          undefined,
          signal,
        );
        const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
        let pending = "";
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          const lines = (pending + chunk.value).split("\n");
          pending = lines.pop()!;
          for (const line of lines) {
            const x = JSON.parse(line);
            if (x.error) throw Error(x.error);
            if (x.done) {
              done = true;
              break;
            }
            set(
              (x.file || x.status) +
                " · " +
                (x.total
                  ? Math.round((100 * (x.completed || 0)) / x.total) + "%"
                  : ""),
            );
          }
        }
        if (!done) throw Error("Incomplete download");
      } finally {
        set("");
        reload();
      }
    });
  }
  return (
    <>
      <section>
        <div className="row">
          <h3 className="space">{hw.cpu}</h3>
          <button onClick={reload}>
            <RefreshCw />
            Rescan
          </button>
        </div>
        <p>
          {hw.gpu} · {hw.cuda ? "NVIDIA driver detected" : "CPU inference"} ·{" "}
          {hw.threads} threads
        </p>
        <div className="metrics">
          <div>
            CPU {hw.cpuUse}%<progress max={100} value={hw.cpuUse} />
          </div>
          <div>
            {bytes(hw.available)} available / {bytes(hw.total)}
            <progress max={hw.total} value={hw.total - hw.available} />
          </div>
        </div>
        <small>
          {bytes(hw.disk)} free · Python {hw.python} · {hw.runtime}
        </small>
        <p role="status">
          {hw.action} · {hw.queue} jobs · {hw.indexed} visual vectors ·
          Recommended chat model {hw.recommendation}
        </p>
        {hw.available < 1.5 * 1024 ** 3 && (
          <small>
            Free RAM is low. Close unused apps before running chat and image
            indexing together.
          </small>
        )}
      </section>
      <h2>Local models</h2>
      <p>
        {progress || "Inference loads on demand. Select your chat model below."}
      </p>
      {choices.map(([id, name, size, desc]) => {
        const chat = id.startsWith("qwen");
        const installed = chat
          ? models?.some((m) => m.name === id)
          : hw.installed[id];
        return (
          <div className="row event" key={id}>
            <div className="space">
              <strong>{name}</strong>
              <small>
                {desc} · {size}
              </small>
            </div>
            {installed ? (
              <span>
                <ShieldCheck /> Installed
              </span>
            ) : chat && !models ? (
              <small>Start Ollama</small>
            ) : (
              <button disabled={busy} onClick={() => install(id, size)}>
                <Download />
                Install
              </button>
            )}
          </div>
        );
      })}
      <button
        disabled={busy || !hw.installed.clip}
        onClick={() => {
          if (confirm("Reindex all saved images locally?"))
            work("Indexing images", async (signal) => {
              await api("reindex?approved=true", "POST", undefined, signal);
              reload();
            });
        }}
      >
        Reindex images
      </button>
    </>
  );
}
export function Privacy({
  hw,
  reload,
  work,
}: {
  hw: Hardware;
  reload: () => void;
  work: (action: string, fn: (signal: AbortSignal) => Promise<void>) => void;
}) {
  const [p, edit] = useState<Prefs>({
    days: 0,
    mic: false,
    visual: true,
    preference: "",
    exclude: [],
    ...(hw.prefs as Partial<Prefs>),
  });
  const [saved, mark] = useState(false);
  useEffect(() => mark(false), [p]);
  return (
    <section className="privacy">
      <h3>Local intelligence</h3>
      <label>
        <input
          type="checkbox"
          checked={p.mic}
          onChange={(e) => edit({ ...p, mic: e.target.checked })}
        />{" "}
        Enable hold-to-talk. Browser permission is also required.
      </label>
      <label>
        <input
          type="checkbox"
          checked={p.visual}
          onChange={(e) => edit({ ...p, visual: e.target.checked })}
        />{" "}
        Index new images with installed local models
      </label>
      <label>
        Assistant preference
        <input
          value={p.preference}
          maxLength={300}
          placeholder="For example, use short replies"
          onChange={(e) => edit({ ...p, preference: e.target.value })}
        />
      </label>
      <label>
        Block new memories containing these phrases in their name or extracted
        text
        <input
          placeholder="Comma separated phrases"
          value={p.exclude.join(",")}
          onChange={(e) => edit({ ...p, exclude: e.target.value.split(",") })}
        />
      </label>
      <small>
        OCR can miss private text. Keep sensitive screens out of view.
      </small>
      <label>
        Retention in days · 0 keeps memories indefinitely
        <input
          type="number"
          min={0}
          max={3650}
          value={p.days}
          onChange={(e) => edit({ ...p, days: +e.target.value })}
        />
      </label>
      <button
        className="primary"
        onClick={() => {
          if (
            p.days &&
            !confirm(
              "Permanently delete memories older than " +
                p.days +
                " days now and on future library access?",
            )
          )
            return;
          work("Applying preferences", async () => {
            await api("preferences", "POST", {
              ...p,
              exclude: p.exclude.map((t) => t.trim()).filter(Boolean),
              approved: true,
            });
            reload();
            mark(true);
          });
        }}
      >
        Save preferences
      </button>
      {saved && " Saved"}
    </section>
  );
}
