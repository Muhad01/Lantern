"use client";

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import type { Source } from "@/lib/shared/chat";
import ChatFigure from "./ChatFigure";

type HastNode = { type: string; tagName?: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };
const hastText = (n: HastNode | undefined): string =>
  !n ? "" : n.type === "text" ? (n.value ?? "") : (n.children ?? []).map(hastText).join("");

// [Lecture4.pdf · p.12] or [lecture.mp3 · 03:00–05:00]
const FILE_CITE =
  /\[([^\]\n]{1,160}? · (?:p\.\s?\d+[^\]\n]*|\d{1,2}:\d{2}(?::\d{2})?\s?[–-]\s?\d{1,2}:\d{2}(?::\d{2})?))\](?!\()/g;

/**
 * Turns citations into links before rendering: web `[3]` → chip anchor #src-3 (only when that
 * source exists), file `[Lecture4.pdf · p.12]` → a file-citation link. Code is left untouched.
 */
function linkCitations(md: string, sources: Source[]) {
  const nums = new Set(sources.map((s) => s.n));
  return md
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((chunk, i) =>
      i % 2
        ? chunk
        : chunk
            .replace(/\[(\d{1,2})\](?!\()/g, (m, n) => (nums.has(Number(n)) ? `[${n}](#src-${n})` : m))
            .replace(FILE_CITE, (_, label) => `[${label}](#file-cite)`),
    )
    .join("");
}

const textOf = (children: React.ReactNode): string =>
  typeof children === "string" ? children : Array.isArray(children) ? children.map(textOf).join("") : "";

/** Assistant Markdown: GFM tables/lists, KaTeX maths, inline citations (specs 05, 06). */
export default function Markdown({
  text,
  sources = [],
  idPrefix = "",
  fileLinks = {},
}: {
  text: string;
  sources?: Source[];
  idPrefix?: string;
  /** File name → file id, so page citations open the viewer (spec 06). */
  fileLinks?: Record<string, string>;
}) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          // ```mermaid / ```plot blocks become interactive figures (spec 10 visualization).
          pre({ node, children }) {
            const code = (node as HastNode | undefined)?.children?.find((c) => c.tagName === "code");
            const cls = String((code?.properties?.className as string[] | undefined)?.join(" ") ?? "");
            const lang = /language-(mermaid|plot)(?:\s|$)/.exec(cls)?.[1] as "mermaid" | "plot" | undefined;
            if (lang) return <ChatFigure lang={lang} source={hastText(code).trim()} />;
            return <pre>{children}</pre>;
          },
          a({ href, children }) {
            if (href === "#file-cite") {
              const label = textOf(children);
              const [name, where = ""] = label.split(" · ");
              const id = fileLinks[name.trim()];
              const page = /p\.\s?(\d+)/.exec(where)?.[1];
              if (!id) return <span className="cite-file">{children}</span>;
              return (
                <Link
                  className="cite-file cite-file--link"
                  href={`/files/${id}${page ? `?page=${page}` : ""}`}
                  title={`Open ${name}`}
                >
                  {children}
                </Link>
              );
            }
            if (href?.startsWith("#src-")) {
              const n = Number(href.slice(5));
              const src = sources.find((s) => s.n === n);
              return (
                <a
                  className="cite-web"
                  href={`#${idPrefix}src-${n}`}
                  title={src ? `${src.site}: ${src.title}` : undefined}
                >
                  {n}
                </a>
              );
            }
            return (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(text, sources)}
      </ReactMarkdown>
    </div>
  );
}
