"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import Mermaid from "@/components/study/Mermaid";
import { createActivity } from "@/lib/client/activities";
import { toast } from "@/lib/client/toast";

type PlotSpec = { title?: string; functions: string[]; xDomain?: [number, number]; yDomain?: [number, number] };

function parsePlot(src: string): PlotSpec | null {
  try {
    const o = JSON.parse(src) as Partial<PlotSpec> & { fn?: string };
    const fns = (o.functions ?? (o.fn ? [o.fn] : [])).filter((f) => typeof f === "string" && f.length < 200).slice(0, 6);
    if (!fns.length) return null;
    const dom = (d: unknown) =>
      Array.isArray(d) && d.length === 2 && d.every((n) => Number.isFinite(n)) && d[0] < d[1] ? (d as [number, number]) : undefined;
    return { title: typeof o.title === "string" ? o.title : undefined, functions: fns, xDomain: dom(o.xDomain), yDomain: dom(o.yDomain) };
  } catch {
    return null;
  }
}

/** An interactive function plot (spec 10 visualization: `function-plot`). */
function Plot({ spec, width }: { spec: PlotSpec; width: number }) {
  const el = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    void import("function-plot")
      .then(({ default: functionPlot }) => {
        if (!alive || !el.current) return;
        el.current.innerHTML = "";
        functionPlot({
          target: el.current,
          width,
          height: Math.round(width * 0.6),
          grid: true,
          title: spec.title,
          xAxis: spec.xDomain ? { domain: spec.xDomain } : undefined,
          yAxis: spec.yDomain ? { domain: spec.yDomain } : undefined,
          data: spec.functions.map((fn) => ({ fn })),
        });
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [spec, width]);
  if (error) return <p className="ln-muted">This plot couldn&apos;t be drawn ({spec.functions.join(", ")}).</p>;
  return <div ref={el} className="chat-plot" />;
}

/**
 * ```mermaid and ```plot blocks in chat (spec 10 §7): rendered inline as interactive SVG,
 * full screen on click, and "Open on whiteboard" turns it into a whiteboard lesson.
 */
export default function ChatFigure({ lang, source }: { lang: "mermaid" | "plot"; source: string }) {
  const router = useRouter();
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const plot = lang === "plot" ? parsePlot(source) : null;
  if (lang === "plot" && !plot)
    return (
      <pre>
        <code>{source}</code>
      </pre>
    );

  const toBoard = async () => {
    setBusy(true);
    const what = lang === "mermaid" ? `this diagram:\n\n\`\`\`mermaid\n${source}\n\`\`\`` : `this graph: ${plot!.functions.join(", ")}`;
    const r = await createActivity({ prompt: `Walk me through ${what}\n\nDraw it on the board as you explain.`, tool: "whiteboard" });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    router.push(`/whiteboard/${r.data.activity.id}`);
  };

  const body = (big: boolean) =>
    lang === "mermaid" ? <Mermaid source={source} className="chat-fig__svg" /> : <Plot spec={plot!} width={big ? 860 : 520} />;

  return (
    <figure className="chat-fig">
      <button type="button" className="chat-fig__view" onClick={() => setFull(true)} aria-label="Open the figure full screen">
        {body(false)}
      </button>
      <figcaption className="chat-fig__bar">
        <span className="ln-muted">{lang === "mermaid" ? "Diagram" : (plot?.title ?? "Plot")}</span>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={busy} onClick={() => void toBoard()}>
          {busy ? "Opening…" : "Open on whiteboard"}
        </button>
      </figcaption>
      <Modal open={full} onClose={() => setFull(false)} title={plot?.title ?? "Figure"} width={960}>
        <div className="chat-fig__full">{full && body(true)}</div>
      </Modal>
    </figure>
  );
}
