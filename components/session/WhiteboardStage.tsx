"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/overlay";
import type { WbItem, WbLink } from "@/lib/client/teach/board";
import type { BoardCommand } from "@/lib/shared/teach";
import { roughArrow, roughEllipse, RoughSvgPaths, type RoughPath } from "./rough";
import { I } from "./icons";

type Box = { x: number; y: number; w: number; h: number };
type Figure = { title: string; svg: string };

/**
 * The whiteboard (spec 07 command catalog, spec 09 board): handwritten text and lists that write
 * themselves in, highlighter and underline marks on board text, KaTeX equations, Mermaid/JSON
 * diagrams (click for full screen), slides from the learner's files with their source, quick-check
 * blocks, and rough arrows/circles between items. The board follows the tutor's writing; scrolling
 * away shows "Follow tutor".
 */
export default function WhiteboardStage({
  items,
  links,
  animateFrom,
  zoom = 1,
  font = "hand",
  slideSrc = (fileId, page) => `/api/files/${fileId}/pages/${page}/image?w=1000`,
  captureRef,
}: {
  items: WbItem[];
  links: WbLink[];
  animateFrom: number;
  zoom?: number;
  font?: "hand" | "standard";
  slideSrc?: (fileId: string, page: number) => string;
  /** Receives the board's content node, for exporting notes as images. */
  captureRef?: (el: HTMLDivElement | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [figure, setFigure] = useState<Figure | null>(null);
  const [following, setFollowing] = useState(true);
  const autoScrolling = useRef(0);

  const setRoot = useCallback(
    (el: HTMLDivElement | null) => {
      root.current = el;
      captureRef?.(el);
    },
    [captureRef],
  );

  // Measure items (in unzoomed board coordinates) so arrows and circles can find them.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const next: Record<string, Box> = {};
      el.querySelectorAll<HTMLElement>("[data-el]").forEach((n) => {
        next[n.dataset.el!] = { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight };
      });
      setBoxes(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-el]").forEach((n) => ro.observe(n));
    return () => ro.disconnect();
  }, [items]);

  // Follow the tutor: keep the newest writing in view unless the learner scrolled away.
  const scrollToEnd = useCallback((smooth = true) => {
    const s = scroller.current;
    if (!s) return;
    autoScrolling.current = Date.now();
    s.scrollTo({ top: s.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);
  const newest = items[items.length - 1]?.seq ?? 0;
  useEffect(() => {
    if (following && newest > animateFrom) scrollToEnd();
  }, [newest, animateFrom, following, scrollToEnd]);

  const onScroll = () => {
    const s = scroller.current;
    if (!s) return;
    const atEnd = s.scrollHeight - s.scrollTop - s.clientHeight < 60;
    if (atEnd) setFollowing(true);
    // Our own smooth scroll passes through "not at the end" for a moment: ignore that.
    else if (Date.now() - autoScrolling.current > 700) setFollowing(false);
  };

  const marks = new Map<string, WbLink[]>();
  const paths: { seq: number; paths: RoughPath[]; label?: { x: number; y: number; text: string } }[] = [];
  for (const l of links) {
    if ((l.cmd === "highlight" || l.cmd === "underline") && l.element) {
      marks.set(l.element, [...(marks.get(l.element) ?? []), l]);
    }
    if (l.cmd === "circle" && l.element && boxes[l.element]) {
      const b = boxes[l.element];
      paths.push({
        seq: l.seq,
        paths: roughEllipse(b.x + b.w / 2, b.y + b.h / 2, b.w + 30, b.h + 24, l.seq * 11, "var(--pen-red)"),
      });
    }
    if (l.cmd === "arrow" && l.from && l.to && boxes[l.from] && boxes[l.to]) {
      const [x1, y1, x2, y2] = edgePoints(boxes[l.from], boxes[l.to]);
      paths.push({
        seq: l.seq,
        paths: roughArrow(x1, y1, x2, y2, l.seq * 5, "var(--accent)"),
        label: l.label ? { x: (x1 + x2) / 2 + 8, y: (y1 + y2) / 2 - 6, text: l.label } : undefined,
      });
    }
  }

  return (
    <div className={`tb-wb ln-board${font === "standard" ? " tb-wb--std" : ""}`}>
      <div ref={scroller} className="tb-wb__scroll" onScroll={onScroll}>
        <div ref={setRoot} className="tb-wb__items" style={zoom !== 1 ? { zoom } : undefined}>
          {!items.length && <p className="tb-wb__empty ln-muted">The board is ready.</p>}
          {items.map((it) => (
            <WbItemView
              key={it.seq}
              item={it}
              marks={marks.get(it.id) ?? []}
              animateFrom={animateFrom}
              slideSrc={slideSrc}
              onFigure={setFigure}
            />
          ))}
          <svg className="tb-wb__overlay" aria-hidden="true">
            {paths.map((p) => (
              <g key={p.seq}>
                <RoughSvgPaths paths={p.paths} animate={p.seq > animateFrom} />
                {p.label && (
                  <text x={p.label.x} y={p.label.y} className="tb-wb__arrowlabel">
                    {p.label.text}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      </div>
      {!following && (
        <button
          type="button"
          className="ln-btn ln-btn--primary ln-btn--sm tb-follow"
          onClick={() => {
            setFollowing(true);
            scrollToEnd();
          }}
        >
          ↓ Follow tutor
        </button>
      )}
      <FigureModal figure={figure} onClose={() => setFigure(null)} />
    </div>
  );
}

/** A diagram full screen: × to close, zoom, and replay its drawing. */
function FigureModal({ figure, onClose }: { figure: Figure | null; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [run, setRun] = useState(0);
  const close = () => {
    setScale(1);
    onClose();
  };
  return (
    <Modal open={Boolean(figure)} onClose={close} title={figure?.title || "Figure"} width={1000}>
      {figure && (
        <div className="tb-figmodal">
          <div className="ln-toolbar tb-figmodal__bar">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setScale((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
            >
              {I.minus}
            </button>
            <span className="tb-zoom">{Math.round(scale * 100)}%</span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setScale((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
            >
              {I.plus}
            </button>
            <button type="button" aria-label="Reset zoom" onClick={() => setScale(1)}>
              {I.recenter}
            </button>
            <span className="sep" />
            <button type="button" aria-label="Replay the drawing" onClick={() => setRun((r) => r + 1)}>
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
              </svg>
            </button>
          </div>
          <div className="tb-figmodal__view">
            <div
              key={run}
              className={`tb-figure tb-figure--full${run ? " tb-figure--draw" : ""}`}
              style={{ zoom: scale }}
              dangerouslySetInnerHTML={{ __html: figure.svg }}
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

function edgePoints(a: Box, b: Box) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const clip = (box: Box, from: typeof ac, to: typeof ac) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const t = Math.min(Math.abs(box.w / 2 / (dx || 1e-6)), Math.abs(box.h / 2 / (dy || 1e-6)), 1);
    return { x: from.x + dx * t, y: from.y + dy * t };
  };
  const s = clip(a, ac, bc);
  const e = clip(b, bc, ac);
  return [s.x, s.y, e.x, e.y];
}

/**
 * Wraps the marked phrases of a board text in highlighter / underline spans. A mark without a
 * phrase (or whose phrase isn't in this text) covers the whole text when `whole` is allowed.
 */
function marked(text: string, marks: WbLink[], animateFrom: number, whole: boolean): ReactNode {
  if (!marks.length) return text;
  const lower = text.toLowerCase();
  const spans: { from: number; to: number; m: WbLink }[] = [];
  for (const m of marks) {
    const at = m.phrase ? lower.indexOf(m.phrase.toLowerCase()) : -1;
    const span =
      at >= 0
        ? { from: at, to: at + m.phrase!.length, m }
        : !m.phrase && whole
          ? { from: 0, to: text.length, m }
          : null;
    if (span && !spans.some((s) => span.from < s.to && s.from < span.to)) spans.push(span);
  }
  if (!spans.length) return text;
  spans.sort((a, b) => a.from - b.from);
  const out: ReactNode[] = [];
  let i = 0;
  for (const s of spans) {
    if (s.from > i) out.push(text.slice(i, s.from));
    const anim = s.m.seq > animateFrom ? " tb-mark--in" : "";
    out.push(
      <span
        key={s.m.seq}
        className={
          s.m.cmd === "highlight" ? `tb-mark tb-mark--${s.m.color ?? "yellow"}${anim}` : `tb-under${anim}`
        }
      >
        {text.slice(s.from, s.to)}
      </span>,
    );
    i = s.to;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}

function WbItemView({
  item,
  marks,
  animateFrom,
  slideSrc,
  onFigure,
}: {
  item: WbItem;
  marks: WbLink[];
  animateFrom: number;
  slideSrc: (fileId: string, page: number) => string;
  onFigure: (f: Figure) => void;
}) {
  const animate = item.seq > animateFrom;
  const anim = animate ? " tb-write" : "";
  switch (item.cmd) {
    case "write": {
      const Tag = item.style === "title" ? "h2" : item.style === "heading" ? "h3" : "p";
      return (
        <Tag
          data-el={item.id}
          className={`tb-wb__text tb-wb__text--${item.style ?? "body"} ln-handbody${anim}`}
          style={{ ["--len" as string]: (item.text ?? "").length }}
        >
          {marked(item.text ?? "", marks, animateFrom, true)}
        </Tag>
      );
    }
    case "bullet_list":
      return (
        <ul data-el={item.id} className="tb-wb__list ln-handbody">
          {item.items?.map((t, i) => (
            <li
              key={i}
              className={animate ? "tb-write" : undefined}
              style={{ animationDelay: `${i * 700}ms`, ["--len" as string]: t.length }}
            >
              {marked(t, marks, animateFrom, false)}
            </li>
          ))}
        </ul>
      );
    case "equation":
      return (
        <div
          data-el={item.id}
          className={`tb-wb__eq${animate ? " tb-fade" : ""}${marks.length ? " tb-wb__eq--marked" : ""}`}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(item.latex ?? "", { throwOnError: false, displayMode: true }),
          }}
        />
      );
    case "insert_slide":
      return (
        <figure data-el={item.id} className={`tb-wb__slide ln-snippet${animate ? " tb-fade" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={slideSrc(item.fileId!, item.page!)} alt={item.caption ?? "Slide"} crossOrigin="anonymous" />
          <figcaption className="ln-handbody">{item.caption}</figcaption>
        </figure>
      );
    case "quiz":
      return (
        <div data-el={item.id} className={`tb-wb__quiz${animate ? " tb-fade" : ""}`}>
          <span className="tb-wb__quizlabel">Quick check</span>
          <p className="ln-handbody">{item.text}</p>
          <ol type="A" className="ln-handbody">
            {item.options?.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ol>
        </div>
      );
    case "diagram":
      return <Diagram item={item} animate={animate} onFigure={onFigure} />;
    default:
      return null;
  }
}

let mermaidId = 0;
let mermaidLoad: Promise<typeof import("mermaid").default> | null = null;

/** JSON node/edge spec → Mermaid flowchart. */
function toMermaid(spec: BoardCommand["spec"]): string {
  if (typeof spec === "string") return spec;
  if (!spec) return "";
  const q = (s: string) => s.replace(/"/g, "'");
  const id = (s: string) => `n_${s.replace(/\W/g, "_")}`;
  return [
    "flowchart TD",
    ...spec.nodes.map((n) => `  ${id(n.id)}["${q(n.label)}"]`),
    ...spec.edges.map((e) => `  ${id(e.from)} -->${e.label ? `|"${q(e.label)}"|` : ""} ${id(e.to)}`),
  ].join("\n");
}

function Diagram({ item, animate, onFigure }: { item: WbItem; animate: boolean; onFigure: (f: Figure) => void }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const source = toMermaid(item.spec);

  useEffect(() => {
    let alive = true;
    mermaidLoad ??= import("mermaid").then((m) => m.default);
    void mermaidLoad
      .then(async (mermaid) => {
        const dark = document.documentElement.dataset.theme === "dark";
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: dark ? "dark" : "neutral",
          fontFamily: "inherit",
        });
        const { svg } = await mermaid.render(`tb-mermaid-${++mermaidId}`, source);
        if (alive) setSvg(svg);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [source]);

  return (
    <figure data-el={item.id} className={`tb-wb__diagram${animate ? " tb-fade" : ""}`}>
      {item.label && <figcaption className="tb-wb__diagramtitle">{item.label}</figcaption>}
      {error ? (
        <pre className="tb-wb__diagramsrc">{source}</pre>
      ) : svg ? (
        <button
          type="button"
          className={`tb-figure${animate ? " tb-figure--draw" : ""}`}
          onClick={() => onFigure({ title: item.label ?? "Figure", svg })}
          aria-label="Open the figure full screen"
        >
          <span dangerouslySetInnerHTML={{ __html: svg }} />
        </button>
      ) : (
        <div className="ln-skel" style={{ height: 160, width: 320 }} aria-busy="true" />
      )}
    </figure>
  );
}
