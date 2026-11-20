"use client";

import { useEffect, useState } from "react";

let seq = 0;
let loader: Promise<typeof import("mermaid").default> | null = null;

/** Renders Mermaid source to SVG (lazy-loaded, strict security). */
export function useMermaid(source: string): { svg: string | null; error: boolean } {
  const [state, setState] = useState<{ src: string; svg: string | null; error: boolean }>({
    src: "",
    svg: null,
    error: false,
  });
  useEffect(() => {
    let alive = true;
    loader ??= import("mermaid").then((m) => m.default);
    void loader
      .then(async (mermaid) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: document.documentElement.dataset.theme === "dark" ? "dark" : "neutral",
          fontFamily: "inherit",
        });
        const { svg } = await mermaid.render(`ln-mermaid-${++seq}`, source);
        if (alive) setState({ src: source, svg, error: false });
      })
      .catch(() => alive && setState({ src: source, svg: null, error: true }));
    return () => {
      alive = false;
    };
  }, [source]);
  return state.src === source ? { svg: state.svg, error: state.error } : { svg: null, error: false };
}

export default function Mermaid({ source, className }: { source: string; className?: string }) {
  const { svg, error } = useMermaid(source);
  if (error) return <pre className={`mat-mermaid-src ${className ?? ""}`}>{source}</pre>;
  if (!svg) return <div className="ln-skel" style={{ height: 120 }} aria-busy="true" />;
  return <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}
