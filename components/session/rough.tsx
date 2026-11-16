"use client";

import rough from "roughjs";

const gen = rough.generator();

export type RoughPath = { d: string; stroke: string; strokeWidth: number; fill?: string };

/** Hand-drawn shapes (spec 07: underline, circle, arrows) as SVG path data. `seed` keeps them stable. */
export function roughEllipse(
  cx: number,
  cy: number,
  w: number,
  h: number,
  seed: number,
  stroke: string,
): RoughPath[] {
  return gen
    .toPaths(
      gen.ellipse(cx, cy, w, h, {
        roughness: 1.3,
        bowing: 1.2,
        strokeWidth: 2.2,
        stroke,
        seed: seed % 2 ** 31 || 1,
      }),
    )
    .map((p) => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth }));
}

export function roughLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  stroke: string,
  width = 2.2,
): RoughPath[] {
  return gen
    .toPaths(
      gen.line(x1, y1, x2, y2, {
        roughness: 1.1,
        bowing: 1.5,
        strokeWidth: width,
        stroke,
        seed: seed % 2 ** 31 || 1,
      }),
    )
    .map((p) => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth }));
}

/** A rough arrow from (x1,y1) to (x2,y2) with a two-stroke head. */
export function roughArrow(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  stroke: string,
): RoughPath[] {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = 12;
  return [
    ...roughLine(x1, y1, x2, y2, seed, stroke),
    ...roughLine(x2, y2, x2 - head * Math.cos(a - 0.45), y2 - head * Math.sin(a - 0.45), seed + 1, stroke),
    ...roughLine(x2, y2, x2 - head * Math.cos(a + 0.45), y2 - head * Math.sin(a + 0.45), seed + 2, stroke),
  ];
}

export function RoughSvgPaths({
  paths,
  animate,
  delay = 0,
}: {
  paths: RoughPath[];
  animate: boolean;
  delay?: number;
}) {
  return (
    <>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill="none"
          strokeLinecap="round"
          pathLength={1}
          className={animate ? "tb-draw" : undefined}
          style={{
            stroke: p.stroke,
            strokeWidth: p.strokeWidth,
            ...(animate ? { animationDelay: `${delay + i * 80}ms` } : {}),
          }}
        />
      ))}
    </>
  );
}
