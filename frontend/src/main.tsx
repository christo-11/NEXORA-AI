import { Studio, type Plan } from "./studio";
import { Talk, ReadAloud, LiveVision } from "./live";
import { Manager, Privacy, type Hardware } from "./manager";
import "./intelligence.css";
import { PenTool } from "lucide-react";
import {
  api,
  download,
  Photo,
  bytes,
  date,
  params,
  type Memory,
} from "./shared";
import React, {
  useState as state,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import Markdown from "react-markdown";
const Diagram = React.lazy(() => import("./diagram"));
import {
  House,
  MessageSquare,
  Search,
  Images,
  MousePointer2,
  Workflow,
  Folder,
  History,
  Cpu,
  Settings,
  ScanEye,
  PanelLeft,
  ShieldCheck,
  ArrowUp,
  Paperclip,
  Camera,
  Monitor,
  Plus,
  Pin,
  Trash2,
  Download,
  Check,
  Sun,
  Moon,
  X,
  FileText,
  ChevronRight,
  Play,
  Square,
  LayoutGrid,
  List,
  Copy,
  Save,
  Command,
} from "lucide-react";
import "@xyflow/react/dist/style.css";
import "@fontsource-variable/inter";
import "./style.css";
const pages = [
  "Home",
  "Ask Nexora",
  "Recall",
  "Visual Memory",
  "DeskPilot",
  "Workflows",
  "Files",
  "Activity History",
  "AI Models",
  "Settings",
  "Live Vision",
];
const icons = [
  House,
  MessageSquare,
  Search,
  Images,
  MousePointer2,
  Workflow,
  Folder,
  History,
  Cpu,
  Settings,
  ScanEye,
];
const usePage = create<{ page: number; go: (page: number) => void }>((set) => ({
  page: 0,
  go: (page) => set({ page }),
}));
type Flow = { id: number; name: string; steps: string; runs: number };
type Library = {
  items: Memory[];
  flows: Flow[];
  chat: { question: string; answer: string }[];
  activity: { stamp: string; action: string }[];
  bytes: number;
  ocr: boolean;
};
function Orb({ mode }: { mode: string }) {
  const canvas = ref<HTMLCanvasElement>(null);
  effect(() => {
    const c = canvas.current!.getContext("2d")!;
    let frame = 0;
    function draw(t: number) {
      c.clearRect(0, 0, 400, 400);
      for (let i = 0; i < 1650; i++) {
        let y = 1 - i / 825,
          r = Math.sqrt(1 - y * y),
          a = i * 2.4 + t * (mode === "Ready" ? 0.00023 : 0.001),
          z = r * Math.sin(a),
          s = 146 + 10 * Math.sin(6 * y + t * 0.001 + z * 4);
        c.fillStyle =
          "hsla(" +
          (mode === "Error"
            ? 350
            : mode === "Saved"
              ? 164
              : (mode === "Listening"
                  ? 176
                  : mode === "Speaking"
                    ? 208
                    : mode === "Executing"
                      ? 32
                      : mode === "Thinking"
                        ? 288
                        : mode === "Processing"
                          ? 313
                          : 239) +
                y * 30 +
                z * 16) +
          ",100%," +
          (72 + z * 16) +
          "%," +
          (0.58 + 0.4 * z) +
          ")";
        c.beginPath();
        c.arc(200 + s * r * Math.cos(a), 200 + s * y, 1.65 + z * 0.8, 0, 7);
        c.fill();
      }
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        frame = requestAnimationFrame(draw);
    }
    draw(0);
    return () => cancelAnimationFrame(frame);
  }, [mode]);
  return <canvas width="400" height="400" ref={canvas} />;
}
function App() {
  const { page: p, go } = usePage(),
    [small, collapse] = state(false),
    [light, theme] = state(localStorage.theme === "light"),
    [name, profile] = state(localStorage.user || "Christo");
  const [lib, set] = state<Library>({
      items: [],
      activity: [],
      flows: [],
      chat: [],
      bytes: 0,
      ocr: false,
    }),
    [matches, results] = state<Memory[]>([]),
    [q, query] = state(""),
    [day, when] = state(""),
    [source, filter] = state(""),
    [grid, layout] = state(true);
  const [modal, open] = state(""),
    [note, write] = state(""),
    [current, view] = state<Memory>(),
    [body, edit] = state(""),
    [selected, select] = state<number[]>([]);
  const [time, tick] = state(new Date()),
    [message, tell] = state(""),
    [busy, status] = state(""),
    [models, list] = state<{ name: string; size: number }[] | null>(null),
    [model, choose] = state(localStorage.model || ""),
    [answer, stream] = state(""),
    [prompt, type] = state(""),
    [command, cmd] = state("");
  const [steps, stepsTo] = state<string[]>(["Include text"]),
    [title, label] = state("Memory digest"),
    [fid, identify] = state<number>(),
    [teach, record] = state(false);
  const file = ref<HTMLInputElement>(null),
    video = ref<HTMLVideoElement>(null),
    media = ref<MediaStream | null>(null),
    abort = ref<AbortController | null>(null);
  const image = (m: Memory) => m.mime.startsWith("image"),
    picked = lib.items.filter((m) => selected.includes(m.id));
  const active = models?.some(
    (m) => m.name === model && !/cloud|embed/i.test(model),
  );
  const [hw, hardware] = state<Hardware>(),
    [plan, review] = state<Plan>(),
    [voice, setVoice] = state(""),
    [action, activity] = state(""),
    [refs, cite] = state<number[]>([]);
  const [start, from] = state(""),
    [end, until] = state(""),
    [visualScores, scores] = state<Record<number, number>>({});
  function reload() {
    api("hardware")
      .then((r) => r.json())
      .then(hardware)
      .catch(fail);
  }
  effect(() => {
    reload();
    if (p === 8 || p === 10) {
      const t = setInterval(reload, 5000);
      return () => clearInterval(t);
    }
  }, [p]);
  effect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") review(undefined);
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function refreshAll() {
    reload();
    scan();
  }
  function fail(e: any) {
    tell(e.name === "AbortError" ? "Cancelled" : "Error · " + e.message);
  }
  function stop() {
    media.current?.getTracks().forEach((t) => t.stop());
    media.current = null;
    open("");
  }
  function nav(i: number) {
    stop();
    go(i);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  async function refresh() {
    const data: Library = await (await api("state")).json();
    set(data);
    select((ids) => ids.filter((id) => data.items.some((m) => m.id === id)));
  }
  function scan() {
    api("models")
      .then((r) => r.json())
      .then(list)
      .catch(fail);
  }
  effect(() => {
    refresh().catch(fail);
    scan();
    let t = setInterval(() => tick(new Date()), 10000);
    return () => clearInterval(t);
  }, []);
  effect(() => {
    let live = true;
    let t = setTimeout(
      () =>
        api("state?" + params({ q, day, source }))
          .then((r) => r.json())
          .then((d) => {
            if (live) results(d.items);
          })
          .catch(fail),
      150,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [lib, q, day, source]);
  effect(() => {
    if (message) {
      let t = setTimeout(() => tell(""), 5200);
      return () => clearTimeout(t);
    }
  }, [message]);
  effect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        stop();
        abort.current?.abort();
      }
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        stop();
        cmd("");
        open("palette");
      }
    }
    window.addEventListener("keydown", keys);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  async function work(action: string, fn: (s: AbortSignal) => Promise<void>) {
    if (abort.current) return;
    const c = new AbortController();
    abort.current = c;
    status(action);
    tell("");
    try {
      await fn(c.signal);
    } catch (e) {
      fail(e);
    } finally {
      abort.current = null;
      status("");
      refresh().catch(fail);
    }
  }
  function upload(files: File[], source = "File") {
    if (!files.length) return;
    work("Saving", async (s) => {
      let warnings: string[] = [];
      for (const f of files) {
        status("Saving " + f.name);
        if (f.size > 20000000) throw Error("20 MB limit per file");
        const d = await (
          await api("import?" + params({ name: f.name, source }), "POST", f, s)
        ).json();
        select((ids) => [...ids, d.id]);
        if (d.warning) warnings.push(d.warning);
      }
      if (source === "Note") {
        write("");
        stop();
      }
      tell(warnings.join(" ") || "Saved and selected");
    });
  }
  async function camera(screen: boolean) {
    try {
      const v = screen
        ? await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          })
        : await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
      if (!video.current || !document.querySelector("button[data-camera]")) {
        v.getTracks().forEach((t) => t.stop());
        return;
      }
      media.current = v;
      /* Attach the stream after the preview becomes visible. */
      v.getVideoTracks()[0].onended = stop;
      open(screen ? "Screen" : "Camera");
    } catch (e) {
      fail(e);
    }
  }
  function snap() {
    const v = video.current!,
      c = document.createElement("canvas");
    if (!v.videoWidth) return;
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    stop();
    c.toBlob((b) => {
      if (b) upload([new File([b], modal + " " + Date.now() + ".png")], modal);
    });
  }
  function preview(m: Memory) {
    api("item/" + m.id)
      .then((r) => r.json())
      .then((b) => {
        edit(b);
        view(m);
        open("preview");
      })
      .catch(fail);
  }
  function remove(id: number) {
    if (
      confirm(
        id
          ? "Permanently delete this memory and its original stored copy?"
          : "Delete ALL memories? Chat history is separate.",
      )
    )
      work("Deleting", async () => {
        await api("item/" + id + "?approved=true", "DELETE");
        stop();
      });
  }
  function load(f: Flow, copy = false) {
    label(f.name + (copy ? " copy" : ""));
    identify(copy ? undefined : f.id);
    stepsTo(JSON.parse(f.steps));
    nav(4);
  }
  const flow = { id: fid, name: title, steps };
  function report() {
    stop();
    work("Generating Excel", async (s) => {
      const b = await (
        await api(
          "report",
          "POST",
          { ...flow, ids: selected, approved: true },
          s,
        )
      ).blob();
      s.throwIfAborted();
      download(b, "Nexora.xlsx");
      tell("Report downloaded");
    });
  }
  function ask(question: string, scope = selected) {
    if (!question.trim() || busy) return;
    if (
      !/^(what|who|when|why|how|does|is)\b/i.test(question.trim()) &&
      /wire\s?frame|svg|organi[sz]e|categorize|zip|sort copies|excel|xlsx|spreadsheet|report|summari[sz]e|summary|samgrah|extract.*pdf|pdf.*extract|open ollama|വയർഫ്രെയിം|ക്രമീകരി|റിപ്പോർട്ട്|ചുരുക്ക|സംഗ്രഹ/i.test(
        question,
      )
    ) {
      work("Finding evidence", async (signal) => {
        const result: Plan = await (
          await api("plan", "POST", { question, ids: scope }, signal)
        ).json();
        if (result.tool) review(result);
        else
          throw Error("No supported task. Try a summary, report or wireframe.");
      });
      return;
    }
    if (
      hw?.installed.clip &&
      /last see|images containing|sketch|photo|headphones/i.test(question)
    ) {
      query(question);
      filter("");
      when("");
      nav(3);
      visualSearch(undefined, question, "", "");
      return;
    }
    chat(question);
  }
  function visualSearch(
    similar?: number,
    term = q,
    dayValue = day,
    src = source,
  ) {
    work("Comparing images", async (signal) => {
      const items: { id: number; score: number }[] = await (
        await api(
          "visual",
          "POST",
          { query: term, similar, day: dayValue, source: src, start, end },
          signal,
        )
      ).json();
      scores(Object.fromEntries(items.map((m) => [m.id, m.score])));
      rank(items.map((m) => m.id));
    });
  }
  function chat(question: string) {
    if (!question.trim()) return;
    if (!active) {
      query(question);
      when("");
      filter("");
      nav(2);
      return;
    }
    nav(1);
    type("");
    stream("");
    work("Thinking", async (signal) => {
      const response = await api(
        "ask",
        "POST",
        { question, model, ids: selected.slice(0, 6) },
        signal,
      );
      cite(
        (response.headers.get("X-Memory-Ids") || "")
          .split(",")
          .filter(Boolean)
          .map(Number),
      );
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const r = await reader.read();
        if (r.done) break;
        stream((a) => a + decoder.decode(r.value, { stream: true }));
      }
      stream("");
      tell("Response saved");
    });
  }
  const add = (
    <>
      <button onClick={() => file.current?.click()}>
        <Paperclip />
        Import
      </button>
      <button onClick={() => open("capture")}>
        <Camera />
        Capture
      </button>
      <button onClick={() => open("note")}>
        <Plus />
        Note
      </button>
    </>
  );
  const compose = (
    <div className="compose">
      <div className="row wrap">
        <Talk
          allowed={!!(hw?.prefs.mic && hw.installed.voice)}
          onText={(v) => type((old) => old + " " + v)}
          setMode={setVoice}
          fail={fail}
        />
        <small>
          {voice || (!hw?.prefs.mic ? "Enable voice in Settings" : "")}
        </small>
      </div>
      <textarea
        aria-label="Command"
        value={prompt}
        onChange={(e) => type(e.target.value)}
        placeholder={
          active
            ? "Ask Nexora about your selection…"
            : "Search memories or ask for a wireframe, summary or report…"
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            ask(prompt);
          }
        }}
      />
      <div className="row">
        {add}
        <span className="space" />
        <button
          className="primary"
          aria-label="Submit"
          disabled={!!busy || !prompt.trim()}
          onClick={() => ask(prompt)}
        >
          <ArrowUp />
        </button>
      </div>
    </div>
  );
  const gallery = (items: Memory[]) =>
    items.length ? (
      <div className={grid && p !== 6 ? "grid" : "timeline"}>
        {items.map((m) => (
          <article
            key={m.id}
            className={selected.includes(m.id) ? "picked" : ""}
          >
            <button className="card" onClick={() => preview(m)}>
              <div className="pic">
                {image(m) ? (
                  <Photo id={m.id} />
                ) : (
                  <>
                    <FileText />
                    <span>{m.excerpt || m.mime}</span>
                  </>
                )}
              </div>
              <div>
                <strong>
                  {m.pinned === 1 && <Pin />}
                  {m.name}
                </strong>
                <small>
                  {date(m.stamp)} · {m.source} · {bytes(m.bytes)}
                </small>
                {m.objects && m.objects !== "[]" && (
                  <small>
                    {Array.from(
                      new Set(JSON.parse(m.objects).map((o: any) => o.label)),
                    ).join(" / ")}
                  </small>
                )}
                {ranking && visualScores[m.id] != null && (
                  <small>CLIP similarity {visualScores[m.id]}</small>
                )}
                {(!grid || p === 6) && <p>{m.excerpt}</p>}
              </div>
            </button>
            <button
              aria-label={"Select " + m.name}
              className="pick"
              onClick={() =>
                select((ids) =>
                  ids.includes(m.id)
                    ? ids.filter((i) => i !== m.id)
                    : [...ids, m.id],
                )
              }
            >
              {selected.includes(m.id) && <Check />}
            </button>
          </article>
        ))}
      </div>
    ) : (
      <section className="empty">
        <Images />
        <h3>
          {lib.items.length ? "No matches here" : "Your memory starts here"}
        </h3>
        <p>
          {lib.items.length
            ? "Try fewer keywords or clear your filters."
            : "Drop an image, PDF or text file here, or save a note."}
        </p>
        {!lib.items.length && add}
      </section>
    );
  const workflows = (
    <>
      {lib.flows.map((f) => (
        <section key={f.id} className="row">
          <Workflow />
          <div className="space">
            <strong>{f.name}</strong>
            <small>{f.runs} runs · Excel output</small>
          </div>
          <button onClick={() => load(f, true)}>
            <Copy />
            Duplicate
          </button>
          <button onClick={() => load(f)}>
            Open
            <ChevronRight />
          </button>
        </section>
      ))}
      {!lib.flows.length && (
        <button onClick={() => nav(4)}>
          <Plus />
          Build your first Excel workflow
        </button>
      )}
    </>
  );
  const events = lib.activity.slice(0, p === 0 ? 4 : 100).map((e, i) => (
    <div className="event row" key={i}>
      <History />
      {e.action}
      <span className="space" />
      <small>{date(e.stamp)}</small>
    </div>
  ));
  const [ranking, rank] = state<number[] | null>(null);
  effect(() => {
    rank(null);
    scores({});
  }, [q, day, source, p, start, end]);
  const embedder = models?.find(
    (m) => /embed/i.test(m.name) && !/cloud/i.test(m.name),
  );
  const ordered = ranking
    ? ranking.flatMap((id) => lib.items.filter((m) => m.id === id))
    : matches;
  const visible = ordered
    .filter(
      (m) =>
        (!start || m.stamp.slice(11, 16) >= start) &&
        (!end || m.stamp.slice(11, 16) <= end),
    )
    .filter((m) => (p === 3 ? image(m) : p === 6 ? m.source === "File" : true));
  const live = ["Camera", "Screen"].includes(modal);
  effect(() => {
    if (live && video.current && media.current) {
      video.current.srcObject = media.current;
      video.current.play().catch((e) => {
        if (media.current) fail(e);
      });
    }
  }, [live]);
  return (
    <div
      className={"app " + (light ? "light " : "") + (small ? "small" : "")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!modal) upload(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        hidden
        ref={file}
        multiple
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.txt,.md,.csv,.pdf"
        onChange={(e) => {
          upload(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {plan && (
        <Studio
          key={plan.ticket}
          plan={plan}
          close={() => {
            review(undefined);
            activity("");
          }}
          activity={activity}
          done={() => refresh().catch(fail)}
        />
      )}
      <aside>
        <div className="brand row">
          <svg viewBox="0 0 36 36">
            <path fill="#9180ff" d="M2 31V5h7l17 17V5h8v26h-7L10 14v17z" />
            <path fill="#64b1ff" d="M13 5h10v10zM13 21l10 10H13z" />
          </svg>
          <b>
            NEXORA <i>AI</i>
          </b>
        </div>
        {pages.map((v, i) => {
          let Icon = icons[i];
          return (
            <button
              key={v}
              title={v}
              className={p === i ? "active" : ""}
              onClick={() => nav(i)}
            >
              <Icon />
              <span>{v}</span>
            </button>
          );
        })}
        <div className="space" />
        <button onClick={() => nav(8)} title="Local models">
          <Cpu />
          <span>{active ? model : "Keyword mode"}</span>
        </button>
        <button title="Privacy" onClick={() => nav(9)}>
          <ShieldCheck />
          <span>Local · {bytes(lib.bytes)}</span>
        </button>
        <button title="Profile" onClick={() => nav(9)}>
          <b className="avatar">{name[0]}</b>
          <span>{name}</span>
        </button>
      </aside>
      <main>
        <header className="row">
          <button aria-label="Sidebar" onClick={() => collapse(!small)}>
            <PanelLeft />
          </button>
          {pages[p]}
          {(voice || busy || action) && (
            <div className="row mini">
              <Orb mode={voice || busy || action} />
              <small>{voice || busy || action}</small>
            </div>
          )}
          <span className="space" />
          {!!selected.length && (
            <>
              <button onClick={() => nav(4)}>
                {selected.length} selected <ChevronRight />
              </button>
              <button title="Deselect all" onClick={() => select([])}>
                <X />
              </button>
            </>
          )}
          <button
            onClick={() => {
              cmd("");
              open("palette");
            }}
          >
            <Command />
            Ctrl K
          </button>
        </header>
        <div className="content" key={p}>
          {p !== 0 && <h1>{pages[p]}</h1>}
          {p === 0 && (
            <>
              <center>
                <small>
                  {time.toLocaleString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </small>
                <button
                  className="orb"
                  title="Open command palette"
                  onClick={() => {
                    cmd("");
                    open("palette");
                  }}
                >
                  <Orb
                    mode={
                      voice ||
                      action ||
                      busy ||
                      (message.startsWith("Error")
                        ? "Error"
                        : message
                          ? "Saved"
                          : "Ready")
                    }
                  />
                </button>
                <h1>
                  Good{" "}
                  {time.getHours() < 12
                    ? "morning"
                    : time.getHours() < 18
                      ? "afternoon"
                      : "evening"}
                  , {name}
                </h1>
              </center>
              {compose}
              <div className="row center">
                <button onClick={() => nav(active ? 1 : 8)}>
                  <Cpu />
                  {active ? model : "Set up local AI"}
                </button>
                <button onClick={() => nav(selected.length ? 4 : 2)}>
                  {selected.length ? "Create Excel report" : "Explore Recall"}
                  <ChevronRight />
                </button>
                <button
                  onClick={() =>
                    ask("Create an editable wireframe from my sketch", [])
                  }
                >
                  <PenTool />
                  Sketch to SVG
                </button>
              </div>
              <div className="row">
                <h2 className="space">Recent memories</h2>
                <button onClick={() => nav(2)}>
                  View all
                  <ChevronRight />
                </button>
              </div>
              {gallery([...lib.items].sort((a, b) => b.id - a.id).slice(0, 4))}
              <h2>Frequent workflows</h2>
              {workflows}
              {events.length > 0 && (
                <>
                  <h2>Recent activity</h2>
                  {events}
                </>
              )}
            </>
          )}
          {p === 1 && (
            <>
              <p>
                {active
                  ? "Local chat · " +
                    model +
                    " · Uses up to six selected memories, or searches Recall if none are selected."
                  : "Select a model under AI Models to chat. Search is available offline."}
              </p>
              {picked
                .filter((m) => selected.slice(0, 6).includes(m.id))
                .map((m) => (
                  <button key={m.id} onClick={() => preview(m)}>
                    [{m.id}] {m.name}
                  </button>
                ))}
              {refs.length > 0 && (
                <section>
                  Retrieved evidence{" "}
                  {lib.items
                    .filter((m) => refs.includes(m.id))
                    .map((m) => (
                      <button key={m.id} onClick={() => preview(m)}>
                        [{m.id}] {m.name}
                      </button>
                    ))}
                </section>
              )}
              {lib.chat.map((h, i) => (
                <section key={i}>
                  <h3>{h.question}</h3>
                  <ReadAloud text={h.answer} mode={setVoice} fail={fail} />
                  <Markdown
                    skipHtml
                    allowedElements={[
                      "p",
                      "strong",
                      "em",
                      "pre",
                      "code",
                      "ul",
                      "ol",
                      "li",
                      "h1",
                      "h2",
                      "h3",
                      "blockquote",
                      "br",
                    ]}
                  >
                    {h.answer}
                  </Markdown>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(h.answer)
                        .then(() => tell("Copied"))
                        .catch(fail)
                    }
                  >
                    <Copy />
                    Copy
                  </button>
                  <button
                    onClick={() =>
                      download(new Blob([h.answer]), "Response.md")
                    }
                  >
                    <Download />
                    Export
                  </button>
                  {active && (
                    <button disabled={!!busy} onClick={() => ask(h.question)}>
                      Ask again
                    </button>
                  )}
                </section>
              ))}
              {answer && <section>{answer}</section>}
              {compose}
            </>
          )}
          {[2, 3, 6].includes(p) && (
            <>
              <div className="row wrap">
                <input
                  className="space"
                  placeholder="Search names and indexed text"
                  value={q}
                  onChange={(e) => query(e.target.value)}
                />
                <input
                  aria-label="Date"
                  type="date"
                  value={day}
                  onChange={(e) => when(e.target.value)}
                />
                {embedder && (
                  <button
                    disabled={!!busy || !q.trim()}
                    onClick={() =>
                      ranking
                        ? rank(null)
                        : work("Ranking locally", async (signal) => {
                            rank(
                              await (
                                await api(
                                  "semantic",
                                  "POST",
                                  { q, day, source, model: embedder.name },
                                  signal,
                                )
                              ).json(),
                            );
                          })
                    }
                  >
                    {ranking ? "Use keywords" : "Semantic search"}
                  </button>
                )}
                {p !== 6 && (
                  <select
                    value={source}
                    onChange={(e) => filter(e.target.value)}
                  >
                    {["", "File", "Note", "Camera", "Screen"].map((x) => (
                      <option key={x} value={x}>
                        {x || "All sources"}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => {
                    query("");
                    rank(null);
                    from("");
                    until("");
                    filter("");
                    when("");
                  }}
                >
                  Reset
                </button>
                {p !== 6 && (
                  <button
                    disabled={!!busy || !q.trim() || !hw?.installed.clip}
                    onClick={() => visualSearch()}
                  >
                    Search by image meaning
                  </button>
                )}
                <label>
                  From{" "}
                  <input
                    type="time"
                    value={start}
                    onChange={(e) => from(e.target.value)}
                  />
                </label>
                <label>
                  To{" "}
                  <input
                    type="time"
                    value={end}
                    onChange={(e) => until(e.target.value)}
                  />
                </label>
                {p !== 6 && (
                  <button title="Change layout" onClick={() => layout(!grid)}>
                    {grid ? <List /> : <LayoutGrid />}
                  </button>
                )}
              </div>
              <div className="row wrap">
                {add}
                <span className="space" />
                <button
                  disabled={!visible.length}
                  onClick={() => select(visible.map((m) => m.id))}
                >
                  Select results ({visible.length})
                </button>
              </div>
              <p>
                {ranking
                  ? "Similarity matches are estimates"
                  : "Keyword matches"}{" "}
                · Timestamps show when items were saved. They cannot confirm
                current location.
              </p>
              {gallery(visible)}
            </>
          )}
          {p === 4 && (
            <>
              <div className="row">
                <input
                  value={title}
                  className="space"
                  onChange={(e) => label(e.target.value)}
                />
                <button
                  disabled={!title.trim() || !!busy}
                  onClick={() =>
                    work("Saving", async () => {
                      await api("flow", "POST", flow);
                      nav(5);
                    })
                  }
                >
                  <Save />
                  Save workflow
                </button>
              </div>
              <section>
                <h3>Use Recall evidence</h3>
                <p>
                  {picked.length
                    ? "Tasks will use only your current selection."
                    : "Search your indexed memories or select files in Recall."}
                </p>
                <button onClick={() => ask("Sketch to wireframe")}>
                  <PenTool />
                  Sketch to SVG
                </button>
                <button onClick={() => ask("Summarize selected documents")}>
                  Summarize
                </button>
                <button onClick={() => ask("Organize selected files")}>
                  Organize copies
                </button>
                <button onClick={() => ask("Extract PDF text")}>
                  Extract PDF
                </button>
              </section>
              <React.Suspense fallback={<div className="diagram" role="status">Loading workflow...</div>}>
                <Diagram steps={steps} />
              </React.Suspense>
              <h2>Report steps</h2>
              <p>
                Record filter and column choices below. Drag nodes to arrange
                the preview.
              </p>
              <button
                className={teach ? "active" : ""}
                onClick={() => {
                  if (!teach) stepsTo([]);
                  record(!teach);
                }}
              >
                {teach ? "Finish recording" : "Teach from scratch"}
              </button>
              {[
                "Newest first",
                "Images only",
                "Documents only",
                "Include text",
              ].map((a) => (
                <button
                  key={a}
                  className={steps.includes(a) ? "active" : ""}
                  onClick={() =>
                    stepsTo(
                      steps.includes(a)
                        ? steps.filter((x) => x !== a)
                        : [
                            ...steps.filter(
                              (x) => !a.endsWith("only") || !x.endsWith("only"),
                            ),
                            a,
                          ],
                    )
                  }
                >
                  {steps.includes(a) ? <Check /> : <Plus />}
                  {a}
                </button>
              ))}
              <h2>Inputs · {picked.length}</h2>
              <button onClick={() => nav(2)}>Choose memories</button>
              {picked.map((m) => (
                <button
                  key={m.id}
                  onClick={() => select(selected.filter((x) => x !== m.id))}
                >
                  {m.name}
                  <X />
                </button>
              ))}
              <section>
                <button
                  className="primary"
                  disabled={!picked.length || !title.trim() || !!busy || teach}
                  onClick={() => open("approval")}
                >
                  <Play />
                  Review run
                </button>
              </section>
            </>
          )}
          {p === 5 && (
            <>
              <button
                className="primary"
                onClick={() => {
                  identify(undefined);
                  stepsTo([]);
                  label("New report");
                  record(false);
                  nav(4);
                }}
              >
                <Plus />
                New workflow
              </button>
              {workflows}
            </>
          )}
          {p === 7 &&
            (events.length ? (
              events
            ) : (
              <p>Your local activity will appear here after your first save.</p>
            ))}
          {p === 10 && (
            <LiveVision
              enabled={!!hw?.installed.detector}
              save={(f) => upload([f], "Camera")}
            />
          )}
          {p === 8 && hw && (
            <Manager
              hw={hw}
              models={models}
              reload={refreshAll}
              busy={!!busy}
              work={work}
            />
          )}
          {p === 9 && hw && <Privacy hw={hw} reload={reload} work={work} />}
          {p === 8 && (
            <>
              <section>
                <h3>Ollama · {models ? "Connected" : "Unavailable"}</h3>
                <p>
                  {models?.length
                    ? "Choose a local text model."
                    : "Start Ollama on localhost and install a local chat model. Recall and Excel work independently."}
                </p>
                <button onClick={scan}>Refresh</button>
                {models
                  ?.filter((m) => !/cloud|embed/i.test(m.name))
                  .map((m) => (
                    <button
                      key={m.name}
                      className={model === m.name ? "active" : ""}
                      onClick={() => choose((localStorage.model = m.name))}
                    >
                      {m.name} · {bytes(m.size)}
                    </button>
                  ))}
                {model && (
                  <button onClick={() => choose((localStorage.model = ""))}>
                    Use keywords
                  </button>
                )}
              </section>
              <section>
                <h3>
                  Image text · {lib.ocr ? "Local OCR available" : "Unavailable"}
                </h3>
                Windows OCR: {hw?.ocr.join(", ") || "unavailable"}. Tesseract
                with eng and mal on PATH takes priority.
              </section>
            </>
          )}
          {p === 9 && (
            <>
              <section>
                <h3>Profile</h3>
                <input
                  aria-label="Name"
                  maxLength={40}
                  value={name}
                  onChange={(e) =>
                    profile((localStorage.user = e.target.value))
                  }
                />
                <button
                  onClick={() => {
                    localStorage.theme = light ? "dark" : "light";
                    theme(!light);
                  }}
                >
                  {light ? <Moon /> : <Sun />}Switch theme
                </button>
              </section>
              <section>
                <h3>Local storage · {bytes(lib.bytes)} of originals</h3>
                <p>
                  Files and messages are stored on this computer without
                  application encryption. Captures start only on request. Escape
                  stops the preview. Deleting memories leaves conversation
                  copies intact.
                </p>
                <button
                  onClick={() =>
                    download(
                      new Blob([JSON.stringify(lib, null, 2)]),
                      "Nexora-index.json",
                    )
                  }
                >
                  Export index and chat
                </button>
                <button
                  onClick={() => {
                    if (confirm("Delete conversation history?"))
                      work("Clearing", async () => {
                        await api("chat?approved=true", "DELETE");
                        stream("");
                      });
                  }}
                >
                  Clear chat
                </button>
                <button className="danger" onClick={() => remove(0)}>
                  Clear memories
                </button>
              </section>
            </>
          )}
        </div>
      </main>
      {modal && (
        <div className="overlay">
          <section
            role="dialog"
            aria-modal="true"
            className={"modal " + (modal === "preview" ? "large" : "")}
          >
            <div className="row">
              <h2 className="space">
                {live ? "Live preview · Esc to stop" : modal}
              </h2>
              <button aria-label="Close" onClick={stop}>
                <X />
              </button>
            </div>
            {modal === "palette" && (
              <>
                <input
                  autoFocus
                  placeholder="Go to or search…"
                  value={command}
                  onChange={(e) => cmd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      query(command);
                      filter("");
                      when("");
                      nav(2);
                    }
                  }}
                />
                {pages.map(
                  (v, i) =>
                    v.toLowerCase().includes(command.toLowerCase()) && (
                      <button key={v} onClick={() => nav(i)}>
                        {v}
                      </button>
                    ),
                )}
                {lib.flows
                  .filter((f) =>
                    f.name.toLowerCase().includes(command.toLowerCase()),
                  )
                  .map((f) => (
                    <button key={f.id} onClick={() => load(f)}>
                      {f.name}
                    </button>
                  ))}
                <p>Enter to search Recall</p>
              </>
            )}
            {modal === "note" && (
              <>
                <textarea
                  autoFocus
                  placeholder="What should Nexora remember?"
                  value={note}
                  onChange={(e) => write(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!note.trim() || !!busy}
                  onClick={() =>
                    upload(
                      [
                        new File(
                          [note],
                          note.trim().split("\n")[0].slice(0, 64),
                        ),
                      ],
                      "Note",
                    )
                  }
                >
                  Save note
                </button>
              </>
            )}
            {modal === "capture" && (
              <>
                <p>
                  Choose a source without private sessions, passwords or
                  sensitive fields. Only the frame you save is stored.
                </p>
                <button data-camera="true" onClick={() => camera(false)}>
                  <Camera />
                  Webcam
                </button>
                <button onClick={() => camera(true)}>
                  <Monitor />
                  Select window or screen
                </button>
              </>
            )}
            <video hidden={!live} ref={video} muted autoPlay playsInline />
            {live && (
              <>
                <button onClick={stop}>
                  <Square />
                  Stop
                </button>
                <button className="primary" onClick={snap}>
                  Save frame
                </button>
              </>
            )}
            {modal === "preview" && current && (
              <>
                {image(current) && (
                  <>
                    <Photo id={current.id} full />
                    <button
                      onClick={() => {
                        stop();
                        ask("Create editable wireframe", [current.id]);
                      }}
                    >
                      Trace wireframe
                    </button>
                    <button
                      disabled={!hw?.installed.clip}
                      onClick={() => {
                        nav(3);
                        query("");
                        when("");
                        filter("");
                        visualSearch(current.id, "", "", "");
                      }}
                    >
                      Find similar images
                    </button>
                  </>
                )}
                <input
                  value={current.name}
                  onChange={(e) => view({ ...current, name: e.target.value })}
                />
                <p>
                  {current.source} · {date(current.stamp)} · Searchable text
                  (original unchanged)
                </p>
                <textarea value={body} onChange={(e) => edit(e.target.value)} />
                <button
                  className={current.pinned ? "active" : ""}
                  onClick={() =>
                    view({ ...current, pinned: 1 - current.pinned })
                  }
                >
                  <Pin />
                  Pinned
                </button>
                <button
                  className="primary"
                  disabled={!current.name.trim()}
                  onClick={() =>
                    work("Saving", async () => {
                      await api(
                        "item/" +
                          current.id +
                          "?" +
                          params({
                            name: current.name,
                            pinned: String(current.pinned),
                          }),
                        "PATCH",
                        { body },
                      );
                      stop();
                    })
                  }
                >
                  Save changes
                </button>
                <button
                  onClick={() =>
                    api("item/" + current.id + "?part=data")
                      .then((r) => r.blob())
                      .then((b) =>
                        download(
                          b,
                          current.source === "Note" ? "Note.txt" : current.name,
                        ),
                      )
                      .catch(fail)
                  }
                >
                  <Download />
                  Original
                </button>
                <button className="danger" onClick={() => remove(current.id)}>
                  <Trash2 />
                  Delete
                </button>
              </>
            )}
            {modal === "approval" && (
              <>
                <h3>{title}</h3>
                <p>
                  Read {picked.length} saved copies · {steps.join(" → ")} →
                  Download Excel. Originals stay unchanged.
                </p>
                {picked.map((m) => (
                  <p key={m.id}>{m.name}</p>
                ))}
                <button className="primary" onClick={report}>
                  Approve and download
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {(busy || message) && (
        <section className="toast" role="status">
          {busy || message}
          {busy && (
            <button onClick={() => abort.current?.abort()}>Cancel</button>
          )}
        </section>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
