import { useState, useRef } from "react";
import {
  Check,
  Download,
  Plus,
  Trash2,
  X,
  ChevronRight,
  PenTool,
} from "lucide-react";
import { api, download, Photo, type Memory } from "./shared";

export type Plan = {
  tool: string;
  steps: string[];
  ticket: string;
  candidates: Memory[];
};
type Shape = {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "rect" | "line" | "ellipse";
  label: string;
};
type Drawing = { width: number; height: number; shapes: Shape[] };
function Editor({ draft, source }: { draft: Drawing; source: Memory }) {
  const [shapes, set] = useState(draft.shapes),
    [idx, pick] = useState(0),
    [reference, toggle] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ i: number; x: number; y: number } | null>(null);
  const active = shapes[idx];
  function adjust(values: Partial<Shape>, i = idx) {
    set((s) => s.map((r, j) => (i === j ? { ...r, ...values } : r)));
  }
  function point(e: React.PointerEvent) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
  }
  function exportSVG() {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement;
    copy.removeAttribute("class");
    copy.querySelectorAll("[data-editor]").forEach((n) => n.remove());
    download(
      new Blob([new XMLSerializer().serializeToString(copy)], {
        type: "image/svg+xml",
      }),
      "Nexora-wireframe.svg",
    );
  }
  return (
    <>
      <div className="row wrap">
        <h3 className="space">Wireframe · {shapes.length} layers</h3>
        <button onClick={() => toggle(!reference)}>
          {reference ? "Hide" : "Show"} original
        </button>
        <button
          onClick={() => {
            set(draft.shapes);
            pick(0);
          }}
        >
          Reset trace
        </button>
        <button
          className="primary"
          disabled={!shapes.length}
          onClick={exportSVG}
        >
          <Download />
          Export SVG
        </button>
      </div>
      {reference && <Photo id={source.id} full />}
      <div className="nx-editor">
        <svg
          className="artboard"
          ref={svg}
          viewBox={"0 0 " + draft.width + " " + draft.height}
          width={draft.width}
          height={draft.height}
          onPointerMove={(e) => {
            if (drag.current) {
              const { i, x, y } = drag.current,
                p = point(e);
              adjust({ x: Math.round(p.x - x), y: Math.round(p.y - y) }, i);
            }
          }}
          onLostPointerCapture={() => (drag.current = null)}
        >
          <rect width="100%" height="100%" fill="#ffffff" />
          {shapes.map(({ x, y, w, h, kind, label }, i) => (
            <g
              key={i}
              transform={"translate(" + x + " " + y + ")"}
              onPointerDown={(e) => {
                e.preventDefault();
                pick(i);
                const pos = point(e);
                drag.current = { i, x: pos.x - x, y: pos.y - y };
                svg.current!.setPointerCapture(e.pointerId);
              }}
              stroke="#344260"
              strokeWidth={Math.max(1, draft.width / 480)}
              fill="#f4f6fb"
            >
              {kind === "rect" ? (
                <rect width={w} height={h} rx={Math.min(9, h / 5)} />
              ) : kind === "ellipse" ? (
                <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} />
              ) : (
                <line
                  x1="0"
                  y1={h / 2}
                  x2={w}
                  y2={h / 2}
                  strokeWidth={Math.max(3, h / 2)}
                />
              )}
              {label && (
                <text
                  x={w / 2}
                  y={h / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#16244c"
                  stroke="none"
                  fontFamily="sans-serif"
                  fontSize={Math.max(
                    8,
                    Math.min(h * 0.5, 22, w / (0.6 * label.length)),
                  )}
                >
                  {label}
                </text>
              )}
              {i === idx && (
                <rect
                  data-editor=""
                  x="-3"
                  y="-3"
                  width={w + 6}
                  height={h + 6}
                  fill="none"
                  stroke="#8061fb"
                  strokeDasharray="5 3"
                />
              )}
            </g>
          ))}
        </svg>
        <div className="inspector">
          <small>Drag a layer to reposition it.</small>
          {active && (
            <>
              <select
                aria-label="Layer"
                value={idx}
                onChange={(e) => pick(+e.target.value)}
              >
                {shapes.map((s, i) => (
                  <option value={i} key={i}>
                    {i + 1} · {s.label || s.kind}
                  </option>
                ))}
              </select>
              <input
                aria-label="Layer label"
                placeholder="Layer label"
                maxLength={100}
                value={active.label}
                onChange={(e) => adjust({ label: e.target.value })}
              />
              <select
                aria-label="Shape type"
                value={active.kind}
                onChange={(e) =>
                  adjust({ kind: e.target.value as Shape["kind"] })
                }
              >
                {["rect", "ellipse", "line"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              {(["x", "y", "w", "h"] as const).map((k) => (
                <label key={k}>
                  {k.toUpperCase()}
                  <input
                    type="number"
                    value={active[k]}
                    onChange={(e) =>
                      adjust({
                        [k]: Math.max(
                          k === "w" || k === "h" ? 1 : -5000,
                          Math.min(+e.target.value, 5000),
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <button
                onClick={() => {
                  set(shapes.filter((_, i) => i !== idx));
                  pick(0);
                }}
              >
                <Trash2 />
                Remove layer
              </button>
            </>
          )}
          <button
            onClick={() => {
              pick(shapes.length);
              set([
                ...shapes,
                { kind: "rect", x: 20, y: 20, w: 100, h: 50, label: "" },
              ]);
            }}
          >
            <Plus />
            New layer
          </button>
        </div>
      </div>
    </>
  );
}
export function Studio({
  plan,
  close,
  done,
  activity,
}: {
  plan: Plan;
  close: () => void;
  done: () => void;
  activity: (s: string) => void;
}) {
  const single = plan.tool === "wireframe",
    external = plan.tool === "browser";
  const [ids, select] = useState<number[]>(
      single ? [] : plan.candidates.map((m) => m.id),
    ),
    [draft, show] = useState<Drawing>(),
    [output, set] = useState(""),
    [error, warn] = useState(""),
    [running, run] = useState(false);
  const controller = useRef(new AbortController());
  const selected = plan.candidates.find((m) => ids.includes(m.id));
  async function approve() {
    run(true);
    activity("Executing");
    try {
      const r = await api(
        "execute",
        "POST",
        { ticket: plan.ticket, ids, approved: true },
        controller.current.signal,
      );
      if (["report", "organize"].includes(plan.tool)) {
        const b = await r.blob();
        download(
          b,
          plan.tool === "report" ? "Recall.xlsx" : "Recall-copies.zip",
        );
        set("Download started. Original files are unchanged.");
      } else {
        const data = await r.json();
        if (single) show(data);
        else if (external) set(data.url);
        else set(data.text);
      }
      done();
    } catch (e: any) {
      warn(e.message + " · Close and preview again.");
    } finally {
      run(false);
      activity("");
    }
  }
  return (
    <div
      className="overlay"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <section
        role="dialog"
        aria-label="Task preview"
        className="modal large studio"
      >
        <div className="row">
          <PenTool />
          <strong className="space">Recall / DeskPilot</strong>
          <button
            autoFocus
            aria-label="Close task"
            onClick={() => {
              controller.current.abort();
              close();
            }}
          >
            <X />
          </button>
        </div>
        <div className="row wrap route">
          {plan.steps.map((s, i) => (
            <span key={i}>
              <ChevronRight />
              {s}
            </span>
          ))}
        </div>
        {draft && selected ? (
          <Editor draft={draft} source={selected} />
        ) : output ? (
          <>
            <h2>Task result</h2>
            {external ? (
              <a
                href="https://ollama.com/library"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Ollama library
              </a>
            ) : (
              <>
                <p>{output}</p>
                {!["report", "organize"].includes(plan.tool) && (
                  <button
                    onClick={() => download(new Blob([output]), "Recall.txt")}
                  >
                    Export text
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <h2>
              {single
                ? "Confirm your sketch"
                : external
                  ? "Review external destination"
                  : "Review the source memories"}
            </h2>
            <p>
              {external
                ? "Open https://ollama.com/library. No memory content will be shared."
                : plan.candidates.length
                  ? "Review these candidates. Only checked items will be read for this task."
                  : "No matching memories. Clear the current selection, or choose an item in Recall."}
            </p>
            <div className="grid">
              {plan.candidates.map((m) => (
                <article
                  className={ids.includes(m.id) ? "picked" : ""}
                  key={m.id}
                >
                  <button
                    aria-pressed={ids.includes(m.id)}
                    className="card"
                    onClick={() =>
                      select(
                        single
                          ? [m.id]
                          : ids.includes(m.id)
                            ? ids.filter((i) => i !== m.id)
                            : [...ids, m.id],
                      )
                    }
                  >
                    <div className="pic">
                      {m.mime.startsWith("image") ? (
                        <Photo id={m.id} />
                      ) : (
                        <span>{m.excerpt || m.mime}</span>
                      )}
                    </div>
                    <div>
                      <strong>
                        {ids.includes(m.id) && <Check />} {m.name}
                      </strong>
                      <small>
                        {m.stamp.replace("T", " ")} · {m.source}
                      </small>
                      {m.similarity != null && (
                        <small>Visual similarity {m.similarity}</small>
                      )}
                    </div>
                  </button>
                </article>
              ))}
            </div>
            <div className="row review">
              <button
                className="primary"
                disabled={running || !!error || (!external && !ids.length)}
                onClick={approve}
              >
                {running
                  ? "Executing…"
                  : single
                    ? "Approve and trace"
                    : "Approve plan"}
              </button>
              <button
                onClick={() => {
                  controller.current.abort();
                  close();
                }}
              >
                Cancel
              </button>
              <p role="status">{error}</p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
