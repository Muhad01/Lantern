"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PdfMark } from "@/lib/client/teach/board";
import type { Rect } from "@/lib/shared/teach";
import { roughEllipse, roughLine, RoughSvgPaths, type RoughPath } from "./rough";

const NOTE_W = 220;
const HL: Record<string, string> = {
  yellow: "var(--hl-yellow)",
  green: "var(--hl-green)",
  blue: "var(--hl-blue, #BFDDFB)",
};

type Geom = { fw: number; fh: number; x: number; y: number; w: number; h: number };

/**
 * The PDF side of the board (spec 07 command catalog): the page image with highlights,
 * hand-drawn underlines/circles and margin notes connected to their anchor phrase.
 * Spec 08 builds the full walkthrough UI on top of this.
 */
export default function PdfStage({
  fileId,
  page,
  pageCount,
  marks,
  zoom,
  userZoom,
  animateFrom,
  handwriting = true,
}: {
  fileId: string;
  page: number;
  pageCount: number;
  marks: PdfMark[];
  zoom: Rect | "fit";
  userZoom: number;
  animateFrom: number;
  handwriting?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 800, h: 600 });
  const [aspect, setAspect] = useState(4 / 3);
  const frame = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [geom, setGeom] = useState<Geom | null>(null);
  const [loaded, setLoaded] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);

  useLayoutEffect(() => {
    const f = frame.current;
    const i = img.current;
    if (!f || !i) return;
    const measure = () => {
      if (!i.naturalWidth) return;
      setGeom({
        fw: f.clientWidth,
        fh: f.clientHeight,
        x: i.offsetLeft,
        y: i.offsetTop,
        w: i.clientWidth,
        h: i.clientHeight,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(f);
    ro.observe(i);
    return () => ro.disconnect();
  }, [page, loaded]);

  // Fit the page to the viewport (leaving the note margin), then apply the zoom (50–200%).
  useLayoutEffect(() => {
    const v = viewport.current;
    if (!v) return;
    const measure = () => setView({ w: v.clientWidth, h: v.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(v);
    return () => ro.disconnect();
  }, []);
  const baseW = Math.max(240, Math.min(view.w - NOTE_W - 48, (view.h - 24) * aspect));
  const displayW = Math.round(baseW * userZoom);
  // Ask the server for a render sharp enough for this size on this screen (crisp at 200%).
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const renderW = [800, 1200, 1600, 2000].find((w) => w >= displayW * dpr) ?? 2000;
  const src = `/api/files/${fileId}/pages/${page}/image?w=${renderW}`;
  const ready = loaded === page && geom;

  // Margin notes stack down the right margin without overlapping.
  const notes = useMemo(() => {
    if (!geom) return [];
    let bottom = -Infinity;
    return marks
      .filter((m) => m.cmd === "margin_note")
      .map((m) => {
        const r = m.rects[0];
        const lines = (m.text ?? "").split("\n").length;
        const height = lines * 26 + 8;
        let top = geom.y + r.y * geom.h - 8;
        if (top < bottom + 10) top = bottom + 10;
        bottom = top + height;
        const ax = geom.x + Math.min(1, r.x + r.w) * geom.w;
        const ay = geom.y + (r.y + r.h / 2) * geom.h;
        return { m, top, left: geom.x + geom.w + 22, ax, ay };
      });
  }, [marks, geom]);

  const transform = useMemo(() => {
    const z = zoom === "fit" ? null : zoom;
    if (!z || !geom) return "none";
    const s = Math.min(3, Math.max(1, 0.9 / Math.max(z.w, z.h)));
    const cx = geom.x + (z.x + z.w / 2) * geom.w;
    const cy = geom.y + (z.y + z.h / 2) * geom.h;
    return `translate(${geom.fw / 2 - cx * s}px, ${geom.fh / 2 - cy * s}px) scale(${s})`;
  }, [zoom, geom]);

  return (
    <div className="tb-pdf">
      <div className="tb-pdf__viewport" ref={viewport}>
        <div
          ref={frame}
          className="tb-pdf__frame"
          style={{ transform, transformOrigin: "0 0", width: displayW + NOTE_W + 48 }}
        >
          {failed === page ? (
            <div className="tb-pdf__fail ln-muted">Page {page} couldn&apos;t be shown.</div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={page}
              ref={img}
              className="tb-pdf__page"
              src={src}
              alt={`Page ${page}`}
              style={{ width: displayW }}
              onLoad={(e) => {
                const i = e.currentTarget;
                if (i.naturalWidth) setAspect(i.naturalWidth / i.naturalHeight);
                setLoaded(page);
              }}
              onError={() => setFailed(page)}
            />
          )}
          {ready && (
            <svg className="tb-pdf__overlay" width={geom.fw} height={geom.fh} aria-hidden="true">
              {marks.map((m) => {
                const animate = m.seq > animateFrom;
                const px = (r: Rect) => ({
                  x: geom.x + r.x * geom.w,
                  y: geom.y + r.y * geom.h,
                  w: r.w * geom.w,
                  h: r.h * geom.h,
                });
                if (m.cmd === "highlight") {
                  return m.rects.map((r, i) => {
                    const p = px(r);
                    return (
                      <rect
                        key={`${m.seq}-${i}`}
                        x={p.x - 2}
                        y={p.y - 1}
                        width={p.w + 4}
                        height={p.h + 2}
                        rx={3}
                        className={`tb-hl${animate ? " tb-hl--in" : ""}`}
                        style={{ fill: HL[m.color ?? "yellow"], animationDelay: `${i * 260}ms` }}
                      />
                    );
                  });
                }
                if (m.cmd === "underline") {
                  const paths: RoughPath[] = m.rects.flatMap((r, i) => {
                    const p = px(r);
                    return roughLine(
                      p.x,
                      p.y + p.h + 2,
                      p.x + p.w,
                      p.y + p.h + 3,
                      m.seq * 7 + i,
                      "var(--pen-green)",
                    );
                  });
                  return (
                    <g key={m.seq}>
                      <RoughSvgPaths paths={paths} animate={animate} />
                    </g>
                  );
                }
                if (m.cmd === "circle") {
                  const p = px(m.rects[0]);
                  const paths = roughEllipse(
                    p.x + p.w / 2,
                    p.y + p.h / 2,
                    p.w + 26,
                    p.h + 20,
                    m.seq * 13,
                    "var(--pen-red)",
                  );
                  return (
                    <g key={m.seq}>
                      <RoughSvgPaths paths={paths} animate={animate} />
                    </g>
                  );
                }
                return null;
              })}
              {notes.map(({ m, top, left, ax, ay }) => {
                const tx = left - 6;
                const ty = top + 14;
                const mid = (ax + tx) / 2;
                return (
                  <g key={`c${m.seq}`}>
                    <path
                      d={`M ${ax + 4} ${ay} C ${mid} ${ay}, ${mid} ${ty}, ${tx} ${ty}`}
                      pathLength={1}
                      className={m.seq > animateFrom ? "tb-draw" : undefined}
                      style={{
                        fill: "none",
                        stroke: "var(--accent)",
                        strokeWidth: 2,
                        strokeLinecap: "round",
                      }}
                    />
                    <circle cx={ax + 4} cy={ay} r={3.5} style={{ fill: "var(--accent)" }} />
                  </g>
                );
              })}
            </svg>
          )}
          {ready &&
            notes.map(({ m, top, left }) => (
              <div
                key={`n${m.seq}`}
                className={`tb-note${handwriting ? " ln-handbody" : " tb-note--std"}${m.seq > animateFrom ? " tb-write" : ""}`}
                style={{ top, left, width: NOTE_W }}
              >
                {(m.text ?? "").split("\n").map((l, i) => (
                  <div key={i}>{l}</div>
                ))}
              </div>
            ))}
          {!ready && failed !== page && <div className="tb-pdf__loading ln-skel" aria-busy="true" />}
        </div>
      </div>
      <span className="tb-sr" aria-live="polite">
        Page {page} of {pageCount}
      </span>
    </div>
  );
}
