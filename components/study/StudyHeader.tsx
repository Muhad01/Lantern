"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { MATERIAL_LABEL, type MaterialSummary } from "@/lib/shared/study";

/** Title row of a study page: back to Materials, the name (click to rename), sources, actions. */
export default function StudyHeader({
  summary,
  children,
  back = { href: "/materials", label: "Materials" },
}: {
  summary: MaterialSummary;
  children?: ReactNode;
  back?: { href: string; label: string };
}) {
  const [title, setTitle] = useState(summary.title);
  const [editing, setEditing] = useState(false);

  const save = async () => {
    setEditing(false);
    const t = title.trim();
    if (!t || t === summary.title) return setTitle(summary.title);
    const r = await api(`/api/materials/${summary.id}`, { method: "PATCH", body: { title: t } });
    if (!r.ok) {
      setTitle(summary.title);
      toast(r.error, "error");
    }
  };

  return (
    <header className="st-head no-print">
      <div className="st-head__main">
        <Link className="st-head__back ln-muted" href={back.href}>
          ← {back.label}
        </Link>
        {editing ? (
          <input
            className="ln-input st-head__input"
            autoFocus
            value={title}
            maxLength={120}
            aria-label="Name"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void save()}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") {
                setTitle(summary.title);
                setEditing(false);
              }
            }}
          />
        ) : (
          <h1 className="h-title st-head__title">
            <button type="button" className="st-head__rename" title="Rename" onClick={() => setEditing(true)}>
              {title}
              <Icon name="edit" size={14} />
            </button>
          </h1>
        )}
        <div className="st-head__meta">
          <span className="ln-badge ln-badge--neutral">{MATERIAL_LABEL[summary.kind]}</span>
          {summary.sourceFiles.map((f) => (
            <Link key={f.id} className="ln-chip ln-chip--muted st-head__file" href={`/files/${f.id}`} title={`Open ${f.name}`}>
              {f.name}
            </Link>
          ))}
        </div>
      </div>
      {children && <div className="st-head__actions">{children}</div>}
    </header>
  );
}

/** Loading / error states for study pages. */
export function StudyState({ error }: { error: string | null }) {
  if (error)
    return (
      <div className="page">
        <div className="ln-empty">
          <h4>Couldn&apos;t open this</h4>
          <p>{error}</p>
          <Link className="ln-btn ln-btn--secondary" href="/materials">
            All materials
          </Link>
        </div>
      </div>
    );
  return (
    <div className="page" aria-busy="true">
      <div className="ln-skel" style={{ height: 40, width: 320, marginTop: 24 }} />
      <div className="ln-skel" style={{ height: 360, marginTop: 24, borderRadius: 14 }} />
    </div>
  );
}

/** A small "p.12" citation that opens the file at that page. */
export function Cite({ fileId, page, fileName }: { fileId: string; page: number; fileName?: string }) {
  return (
    <Link className="st-cite" href={`/files/${fileId}?page=${page}`} title={`${fileName ?? "Source"} · page ${page}`}>
      p.{page}
    </Link>
  );
}
