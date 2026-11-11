"use client";

import { useState } from "react";
import type { Source } from "@/lib/shared/chat";

const SHOW = 4;

/** The site's own favicon (no third-party favicon service), falling back to its first letter. */
function Favicon({ site }: { site: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="sources__letter">{site[0]?.toUpperCase()}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://${site}/favicon.ico`}
      alt=""
      width={14}
      height={14}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** Web sources under an answer (spec 05): favicon chips, hover shows the snippet, "+N more" expands. */
export default function SourcesStrip({ sources, idPrefix = "" }: { sources: Source[]; idPrefix?: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!sources.length) return null;
  const visible = expanded ? sources : sources.slice(0, SHOW);
  return (
    <div className="sources" aria-label="Web sources">
      <span className="ln-label">Sources</span>
      <div className={expanded ? "sources__list" : "sources__chips"}>
        {visible.map((s) => (
          <a
            key={s.n}
            id={`${idPrefix}src-${s.n}`}
            className="sources__chip"
            href={s.url}
            target="_blank"
            rel="noreferrer noopener"
            title={s.snippet}
          >
            <Favicon site={s.site} />
            <span className="sources__n">{s.n}</span>
            <span className="sources__site">{s.site}</span>
            <span className="sources__title">{s.title}</span>
            {expanded && s.snippet && <span className="sources__snippet">{s.snippet}</span>}
          </a>
        ))}
        {!expanded && sources.length > SHOW && (
          <button type="button" className="ln-chip ln-chip--muted" onClick={() => setExpanded(true)}>
            +{sources.length - SHOW} more
          </button>
        )}
      </div>
    </div>
  );
}
