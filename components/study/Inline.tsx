"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import type { ReactNode } from "react";

/**
 * Inline Markdown for dense study layouts: $maths$, **bold**, *italic* and `code`.
 * Block Markdown goes through the chat renderer instead.
 */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\$([^$\n]+)\$|\*\*([^*]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`/g;
  let last = 0;
  let k = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined)
      out.push(
        <span
          key={k++}
          dangerouslySetInnerHTML={{ __html: katex.renderToString(m[1], { throwOnError: false, displayMode: false }) }}
        />,
      );
    else if (m[2] !== undefined) out.push(<b key={k++}>{m[2]}</b>);
    else if (m[3] !== undefined) out.push(<i key={k++}>{m[3]}</i>);
    else out.push(<code key={k++}>{m[4]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Inline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}

export function Tex({ latex, display = true }: { latex: string; display?: boolean }) {
  return (
    <span
      className={display ? "tex tex--display" : "tex"}
      dangerouslySetInnerHTML={{ __html: katex.renderToString(latex, { throwOnError: false, displayMode: display }) }}
    />
  );
}
