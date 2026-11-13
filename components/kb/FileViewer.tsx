"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import type { FileDetail } from "@/lib/shared/me";
import FileStatus from "./FileStatus";

type PageData = { page: number; label: string; text: string; via: string; hasThumb: boolean };

/** Highlights occurrences of the cited snippet (or query words) in the page text. */
function highlight(text: string, q: string | null) {
  if (!q?.trim()) return [text];
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 3)
    .slice(0, 12);
  if (!words.length) return [text];
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

/** /files/[id]?page=N&q=…: file viewer. Page citations open here (spec 06; spec 08 adds the full PDF session). */
export default function FileViewer() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const [file, setFile] = useState<FileDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<PageData | null>(null);
  const current = Math.max(1, Number(params.get("page")) || 1);
  const q = params.get("q");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await api<{ file: FileDetail }>(`/api/files/${id}`);
      if (!alive) return;
      if (r.ok) setFile(r.data.file);
      else setError(r.error);
    };
    void load();
    const t = setInterval(() => {
      if (file && (file.status === "ready" || file.status === "failed")) return;
      void load();
    }, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id, file]);

  const ready = file?.status === "ready";
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void api<{ page: PageData }>(`/api/files/${id}/pages?page=${current}`).then(
      (r) => alive && setPage(r.ok ? r.data.page : null),
    );
    return () => {
      alive = false;
    };
  }, [id, current, ready]);

  const go = (n: number) =>
    router.replace(`/files/${id}?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`, { scroll: false });
  const text = useMemo(() => (page ? highlight(page.text, q) : null), [page, q]);

  if (error) {
    return (
      <div className="page">
        <div className="ln-empty">
          <h1 className="h-title">File not found</h1>
          <p>{error}</p>
          <Link className="ln-btn ln-btn--secondary" href="/files">
            Knowledge base
          </Link>
        </div>
      </div>
    );
  }
  if (!file)
    return (
      <div className="page">
        <div className="ln-skel" style={{ height: 400 }} aria-busy="true" />
      </div>
    );

  const total = file.pageCount ?? file.pages.length;
  const isPdfLike = file.hasThumbs;
  const media = file.kind === "audio" || file.kind === "video" || file.kind === "image";

  return (
    <div className="page fv">
      <div className="fv-head">
        <Link href="/files" className="ln-link fv-back">
          ‹ Knowledge base
        </Link>
        <h1 className="h-sec fv-title" title={file.name}>
          {file.name}
        </h1>
        <FileStatus f={file} onRetry={async () => void (await api(`/api/files/${id}/retry`, { body: {} }))} />
        <a
          className="ln-btn ln-btn--secondary ln-btn--sm"
          href={`/api/files/${id}/raw`}
          target="_blank"
          rel="noreferrer"
        >
          Open original
        </a>
      </div>

      {!ready ? (
        <p className="ln-muted">
          This file isn&apos;t ready yet. Pages appear here once it has been processed.
        </p>
      ) : (
        <div className="fv-body">
          {isPdfLike && (
            <nav className="fv-thumbs" aria-label="Pages">
              {file.pages.map((p) => (
                <button
                  key={p.page}
                  type="button"
                  className="fv-thumb"
                  aria-current={p.page === current ? "page" : undefined}
                  onClick={() => go(p.page)}
                >
                  {p.hasThumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/files/${id}/pages/${p.page}/thumb`} alt="" loading="lazy" width={110} />
                  ) : (
                    <span className="fv-thumb__blank" />
                  )}
                  <span>{p.label}</span>
                </button>
              ))}
            </nav>
          )}

          <section className="fv-main">
            <div className="fv-pager">
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                disabled={current <= 1}
                onClick={() => go(current - 1)}
              >
                ‹ Prev
              </button>
              <span>
                {file.kind === "audio" || file.kind === "video"
                  ? "Section"
                  : file.kind === "pptx"
                    ? "Slide"
                    : "Page"}{" "}
                <b>{page?.label ?? current}</b> of {total}
              </span>
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                disabled={current >= total}
                onClick={() => go(current + 1)}
              >
                Next ›
              </button>
            </div>
            {isPdfLike && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="fv-page"
                src={`/api/files/${id}/pages/${current}/image?w=1100`}
                alt={`Page ${current}`}
              />
            )}
            {media && file.kind === "image" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="fv-page" src={`/api/files/${id}/raw`} alt={file.name} />
            )}
            {media &&
              file.kind !== "image" &&
              (file.kind === "video" ? (
                <video className="fv-media" src={`/api/files/${id}/raw`} controls preload="metadata" />
              ) : (
                <audio className="fv-media" src={`/api/files/${id}/raw`} controls preload="metadata" />
              ))}
            <div className="fv-text">
              <span className="ln-label">
                {page?.via === "ocr"
                  ? "Text (read by AI)"
                  : page?.via === "transcript"
                    ? "Transcript"
                    : "Text"}
              </span>
              <p>{text ?? "…"}</p>
            </div>
          </section>

          <aside className="fv-side">
            {file.summary ? (
              <>
                {file.summary.doc && (
                  <div className="ln-card fv-card">
                    <span className="ln-label">Overview</span>
                    <p>{file.summary.doc}</p>
                  </div>
                )}
                {file.summary.outline.length > 0 && (
                  <div className="ln-card fv-card">
                    <span className="ln-label">Outline</span>
                    <ol className="fv-outline">
                      {file.summary.outline.map((o, i) => (
                        <li key={`${o.page}-${i}`}>
                          <button type="button" className="link-button" onClick={() => go(o.page)}>
                            {o.title}
                          </button>
                          <span className="ln-muted"> · {o.page}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {file.summary.keyTerms.length > 0 && (
                  <div className="ln-card fv-card">
                    <span className="ln-label">Key terms</span>
                    <div className="ln-row" style={{ gap: 6 }}>
                      {file.summary.keyTerms.map((k) => (
                        <span key={k} className="ln-badge ln-badge--neutral">
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="ln-card fv-card">
                <span className="ln-label">Overview</span>
                <p className="ln-muted">
                  No summary yet. Summaries need an AI provider; the file is still searchable.
                </p>
              </div>
            )}
            <Link className="ln-btn ln-btn--primary ln-btn--block" href={`/home?compose=1`}>
              <Icon name="chat" size={16} /> Ask about this file
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
