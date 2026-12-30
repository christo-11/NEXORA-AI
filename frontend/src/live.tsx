import { useEffect, useRef, useState } from "react";
import { Camera, Play, Pause, Square, Mic, Volume2, X } from "lucide-react";
import { api } from "./shared";

type Detection = { label: string; box: number[]; score: number };
type Track = Detection & { id: number; last: number };
function overlap(a: number[], b: number[]) {
  const [x, y, w, h] = a,
    [l, t, r, d] = b;
  const area =
    Math.max(0, Math.min(x + w, l + r) - Math.max(x, l)) *
    Math.max(0, Math.min(y + h, t + d) - Math.max(y, t));
  return area / (w * h + r * d - area);
}
export function LiveVision({
  save,
  enabled,
}: {
  save: (file: File) => void;
  enabled: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null),
    seq = useRef(0),
    session = useRef(0),
    history = useRef<Track[]>([]),
    frame = useRef<Blob | null>(null);
  const [mode, set] = useState("Off"),
    [tracks, show] = useState<Track[]>([]),
    [error, warn] = useState(""),
    [seen, list] = useState<Track[]>([]);
  const device = useRef<MediaStream | null>(null);
  function stop(reset = true) {
    device.current?.getTracks().forEach((t) => t.stop());
    device.current = null;
    ++session.current;
    const v = video.current;
    if (v) {
      (v.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    }
    if (reset) {
      show([]);
      frame.current = null;
    }
    set("Off");
  }
  async function start() {
    stop();
    history.current = [];
    list([]);
    seq.current = 0;
    const id = ++session.current;
    warn("");
    set("Requesting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 800 }, height: { ideal: 600 } },
        audio: false,
      });
      if (id !== session.current || !video.current || document.hidden) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = video.current;
      device.current = s;
      v.srcObject = s;
      s.getVideoTracks()[0].onended = () => stop();
      await v.play();
      if (id === session.current) set("Live");
    } catch (e: any) {
      if (id === session.current) {
        stop();
        warn(e.message);
      }
    }
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.ctrlKey && e.key.toLowerCase() === "k"))
        stop();
    };
    const hide = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      window.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  useEffect(() => {
    if (mode !== "Live") return;
    const ctrl = new AbortController(),
      canvas = document.createElement("canvas");
    let timer = 0;
    async function next() {
      const v = video.current;
      if (!v || ctrl.signal.aborted) return;
      if (!v.videoWidth || v.readyState < 2) {
        timer = window.setTimeout(next, 100);
        return;
      }
      canvas.width = Math.min(960, v.videoWidth);
      canvas.height = Math.round((canvas.width * v.videoHeight) / v.videoWidth);
      canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
      try {
        const b = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(Error("No frame"))),
            "image/jpeg",
            0.9,
          ),
        );
        const detected: Detection[] = await (
          await api("vision", "POST", b, ctrl.signal)
        ).json();
        if (ctrl.signal.aborted) return;
        const last = Date.now(),
          matched = new Set<number>();
        const fresh = detected.map((d) => {
          const best = history.current
            .filter(
              (s) =>
                s.label === d.label &&
                last - s.last < 1800 &&
                !matched.has(s.id) &&
                overlap(s.box, d.box) > 0.28,
            )
            .sort((a, b) => overlap(b.box, d.box) - overlap(a.box, d.box))[0];
          const id = best?.id ?? ++seq.current;
          matched.add(id);
          return { ...d, id, last };
        });
        frame.current = b;
        history.current = [
          ...fresh,
          ...history.current.filter((t) => !matched.has(t.id)),
        ].slice(0, 40);
        show(fresh);
        list(history.current);
        timer = window.setTimeout(next, 100);
      } catch (e: any) {
        if (!ctrl.signal.aborted) {
          stop();
          warn(e.message);
        }
      }
    }
    next();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [mode]);
  return (
    <>
      <p>
        Local NanoDet · Estimates can be wrong. Nothing is saved until you
        choose Save detection. Escape or leaving this page stops the camera.
      </p>
      <div className="row wrap">
        <span className={mode === "Live" ? "live-dot" : ""}>{mode}</span>
        {mode === "Live" && <span className="vision-count">
          {tracks.length ? `${tracks.length} in frame` : "Scanning…"}
        </span>}
        {mode === "Off" && (
          <button className="primary" disabled={!enabled} onClick={start}>
            <Play />
            Start camera
          </button>
        )}
        {mode === "Live" && (
          <button
            onClick={() => {
              video.current?.pause();
              (video.current?.srcObject as MediaStream)
                ?.getVideoTracks()
                .forEach((t) => (t.enabled = false));
              set("Paused");
            }}
          >
            <Pause />
            Pause
          </button>
        )}
        {mode === "Paused" && (
          <button
            onClick={() => {
              (video.current?.srcObject as MediaStream)
                ?.getVideoTracks()
                .forEach((t) => (t.enabled = true));
              video.current
                ?.play()
                .then(() => set("Live"))
                .catch(() => stop());
            }}
          >
            <Play />
            Resume
          </button>
        )}
        {mode !== "Off" && (
          <button onClick={() => stop()}>
            <Square />
            Stop
          </button>
        )}
        <button
          disabled={!tracks.length}
          onClick={() => {
            if (frame.current)
              save(
                new File(
                  [frame.current],
                  Array.from(new Set(tracks.map((t) => t.label)))
                    .join(", ")
                    .slice(0, 100) +
                    " " +
                    Date.now() +
                    ".jpg",
                  { type: "image/jpeg" },
                ),
              );
          }}
        >
          <Camera />
          Save detection
        </button>
      </div>
      <p role="status">
        {error || (!enabled ? "Install NanoDet in AI Models." : "")}
      </p>
      <div className="vision-grid">
        <div className="camera-feed">
          <video ref={video} muted playsInline />
          {mode === "Off" && (
            <div className="camera-empty">
              <Camera /> Camera off
            </div>
          )}
          {tracks.map((t) => (
            <div
              key={t.id}
              className="tracking"
              style={{
                left: t.box[0] * 100 + "%",
                top: t.box[1] * 100 + "%",
                width: t.box[2] * 100 + "%",
                height: t.box[3] * 100 + "%",
              }}
            >
              <span>
                {t.label} #{t.id} · {Math.round(t.score * 100)}%
              </span>
            </div>
          ))}
        </div>
        <section>
          <h3>Last seen this session</h3>
          {seen.length === 0 && <p>Objects appear here during detection.</p>}
          {seen.slice(0, 10).map((t) => (
            <div className="event" key={t.id}>
              {t.label} #{t.id}
              <small>
                {new Date(t.last).toLocaleTimeString()} ·{" "}
                {Math.round(t.score * 100)}%
              </small>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}

export function Talk({
  allowed,
  onText,
  setMode,
  fail,
}: {
  allowed: boolean;
  onText: (s: string) => void;
  setMode: (s: string) => void;
  fail: (e: any) => void;
}) {
  const wave = useRef<HTMLCanvasElement>(null),
    active = useRef<{ cancel: () => void; finish: () => void } | undefined>(
      undefined,
    ),
    [recording, set] = useState(false);
  const [language, choose] = useState("");
  useEffect(() => {
    const cancel = () => active.current?.cancel();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    const visibility = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancel();
      document.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  async function start() {
    if (active.current || !allowed) return;
    let s: MediaStream | undefined,
      r: MediaRecorder | undefined,
      ctx: AudioContext | undefined,
      frame = 0,
      timeout = 0;
    const ctrl = new AbortController();
    const clean = () => {
      s?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
    const cancel = () => {
      ctrl.abort();
      clean();
      active.current = undefined;
      set(false);
      setMode("");
    };
    const finish = () => {
      if (r?.state === "recording") {
        r.stop();
        clean();
        setMode("Processing");
      } else if (!r) cancel();
    };
    active.current = { cancel, finish };
    set(true);
    setMode("Requesting mic");
    try {
      s = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      if (ctrl.signal.aborted) {
        clean();
        return;
      }
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(s).connect(analyser);
      const values = new Uint8Array(256);
      function render() {
        if (!wave.current) return;
        const c = wave.current.getContext("2d")!;
        analyser.getByteTimeDomainData(values);
        c.clearRect(0, 0, 256, 64);
        c.strokeStyle = "#9d87fa";
        c.beginPath();
        values.forEach((n, i) => c.lineTo(i, n / 4));
        c.stroke();
        frame = requestAnimationFrame(render);
      }
      render();
      const parts: Blob[] = [];
      r = new MediaRecorder(s);
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => {
        if (ctrl.signal.aborted) return;
        try {
          const result = await (
            await api(
              "voice?language=" + language,
              "POST",
              new Blob(parts),
              ctrl.signal,
            )
          ).json();
          if (!result.text) throw Error("No speech detected");
          onText(result.text);
        } catch (e) {
          if (!ctrl.signal.aborted) fail(e);
        } finally {
          if (!ctrl.signal.aborted) cancel();
        }
      };
      r.start();
      setMode("Listening");
      timeout = window.setTimeout(finish, 60000);
    } catch (e) {
      if (!ctrl.signal.aborted) {
        cancel();
        fail(e);
      }
    }
  }
  return (
    <div className="row talk">
      <select
        aria-label="Speech language"
        disabled={recording}
        value={language}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">Auto</option>
        <option value="ml">മലയാളം</option>
        <option value="en">English</option>
      </select>
      <button
        title={
          allowed
            ? "Hold to talk"
            : "Enable microphone in Settings and install Whisper"
        }
        disabled={!allowed}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start();
        }}
        onPointerUp={() => active.current?.finish()}
        onPointerCancel={() => active.current?.cancel()}
        onKeyDown={(e) => {
          if (e.key === " " && !e.repeat) start();
        }}
        onKeyUp={(e) => {
          if (e.key === " ") active.current?.finish();
        }}
      >
        <Mic />
        {recording ? "Release to transcribe" : "Hold to talk"}
      </button>
      {recording && (
        <>
          <canvas ref={wave} width="256" height="64" />
          <button onClick={() => active.current?.cancel()}>
            <X />
            Cancel voice
          </button>
        </>
      )}
    </div>
  );
}
export function ReadAloud({
  text,
  mode,
  fail,
}: {
  text: string;
  mode: (s: string) => void;
  fail: (e: any) => void;
}) {
  const [playing, set] = useState(false);
  function stop() {
    set(false);
    mode("");
    speechSynthesis.cancel();
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && playing) stop();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      if (playing) stop();
    };
  }, [playing]);
  return (
    <button
      onClick={() => {
        if (playing) {
          stop();
          return;
        }
        const lang = /[\u0d00-\u0d7f]/.test(text) ? "ml" : "en";
        const voice = speechSynthesis
          .getVoices()
          .find((v) => v.localService && v.lang.startsWith(lang));
        if (!voice) {
          fail(Error("Install a local " + lang + " voice in Windows."));
          return;
        }
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        u.onend = u.onerror = () => {
          set(false);
          mode("");
        };
        set(true);
        mode("Speaking");
        speechSynthesis.speak(u);
      }}
    >
      <Volume2 />
      {playing ? "Stop speaking" : "Read aloud"}
    </button>
  );
}
