"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Lumi } from "@/components/Brand";
import { useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { download } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import { MATERIAL_LABEL, materialHref, type MaterialKind, type MaterialSummary } from "@/lib/shared/study";
import { countLabel, KIND_ICON } from "./kinds";

const TABS: { id: string; label: string; kinds: MaterialKind[] | null }[] = [
  { id: "all", label: "All", kinds: null },
  { id: "cheatsheets", label: "Cheatsheets", kinds: ["cheatsheet"] },
  { id: "flashcards", label: "Flashcards", kinds: ["flashcards"] },
  { id: "quizzes", label: "Quizzes", kinds: ["quiz"] },
  { id: "plans", label: "Plans", kinds: ["plan"] },
  { id: "notes", label: "Notes", kinds: ["summary", "notes", "practice_questions"] },
  { id: "gaps", label: "Gap reports", kinds: ["gap_report"] },
];

/** Default export format per kind (the ⋯ menu's Export). */
const EXPORT: Record<MaterialKind, { format: string; label: string }[]> = {
  cheatsheet: [{ format: "md", label: "Markdown" }],
  flashcards: [
    { format: "anki", label: "Anki" },
    { format: "csv", label: "CSV" },
  ],
  quiz: [{ format: "md", label: "Markdown (with answers)" }],
  plan: [
    { format: "ics", label: "Calendar (.ics)" },
    { format: "md", label: "Markdown" },
  ],
  summary: [{ format: "md", label: "Markdown" }],
  notes: [{ format: "md", label: "Markdown" }],
  practice_questions: [{ format: "md", label: "Markdown" }],
  gap_report: [{ format: "md", label: "Markdown" }],
};

/** `/materials` (spec 10 §10): everything the study tools made, by type. */
export default function MaterialsLibrary() {
  const [tab, setTab] = useState("all");
  const [items, setItems] = useState<MaterialSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ materials: MaterialSummary[] }>("/api/materials");
    if (r.ok) setItems(r.data.materials);
    else setError(r.error);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const kinds = TABS.find((t) => t.id === tab)?.kinds;
  const shown = (items ?? []).filter((m) => !kinds || kinds.includes(m.kind));

  return (
    <div className="page mat-lib">
      <header className="mat-lib__head">
        <div>
          <h1 className="h-title">Materials</h1>
          <p className="ln-muted" style={{ margin: "4px 0 0" }}>
            Cheatsheets, decks, quizzes, plans, notes and gap reports you&apos;ve made.
          </p>
        </div>
        <Link className="ln-btn ln-btn--primary" href="/home">
          <Icon name="plus" size={16} /> Make something
        </Link>
      </header>
      <nav className="mat-tabs" role="tablist" aria-label="Material types">
        {TABS.map((t) => {
          const n = (items ?? []).filter((m) => !t.kinds || t.kinds.includes(m.kind)).length;
          return (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.label}
              {items && n > 0 && <span className="mat-tabs__n">{n}</span>}
            </button>
          );
        })}
      </nav>

      {error && <div className="ln-banner ln-banner--danger">{error}</div>}
      {!items && !error && (
        <div className="mat-grid" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ln-skel" style={{ height: 150, borderRadius: 14 }} />
          ))}
        </div>
      )}
      {items && !shown.length && (
        <div className="ln-empty">
          <Lumi width={64} float />
          <h4>{tab === "all" ? "Nothing here yet" : `No ${TABS.find((t) => t.id === tab)?.label.toLowerCase()} yet`}</h4>
          <p>
            Pick a tool in the composer (Cheatsheet, Flashcards, Quiz, Study Planner) or just ask Lumi, and what it makes
            lands here.
          </p>
          <Link className="ln-btn ln-btn--secondary" href="/home">
            Go to Home
          </Link>
        </div>
      )}
      {shown.length > 0 && (
        <div className="mat-grid">
          {shown.map((m) => (
            <MaterialTile key={m.id} m={m} onChanged={load} />
          ))}
        </div>
      )}
    </div>
  );
}

function MaterialTile({ m, onChanged }: { m: MaterialSummary; onChanged: () => void }) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(m.title);
  const [confirm, setConfirm] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(menu, () => setMenu(false), root);
  const count = countLabel(m.kind, m.count);

  const rename = async () => {
    setRenaming(false);
    const t = title.trim();
    if (!t || t === m.title) return setTitle(m.title);
    const r = await api(`/api/materials/${m.id}`, { method: "PATCH", body: { title: t } });
    if (!r.ok) {
      setTitle(m.title);
      return toast(r.error, "error");
    }
    onChanged();
  };
  const duplicate = async () => {
    setMenu(false);
    const r = await api<{ id: string }>(`/api/materials/${m.id}/duplicate`, { method: "POST" });
    if (!r.ok) return toast(r.error, "error");
    toast("Duplicated.");
    onChanged();
  };
  const remove = async () => {
    setConfirm(false);
    const r = await api(`/api/materials/${m.id}`, { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    toast("Deleted.");
    onChanged();
  };

  return (
    <article className="mat-tile">
      <Link className="mat-tile__link" href={materialHref(m.kind, m.id)} aria-label={`Open ${m.title}`} />
      <div className="mat-tile__top">
        <span className="ln-tile">
          <Icon name={KIND_ICON[m.kind]} size={20} />
        </span>
        <span className="ln-badge ln-badge--neutral">{MATERIAL_LABEL[m.kind]}</span>
        <div className="mat-tile__menu" ref={root}>
          <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label={`More for ${m.title}`} aria-expanded={menu} onClick={() => setMenu((o) => !o)}>
            ⋯
          </button>
          {menu && (
            <div className="ln-menu mat-tile__pop" role="menu">
              <button type="button" role="menuitem" className="ln-menu__item" onClick={() => (setMenu(false), setRenaming(true))}>
                Rename
              </button>
              <button type="button" role="menuitem" className="ln-menu__item" onClick={() => void duplicate()}>
                Duplicate
              </button>
              {m.kind === "flashcards" && (
                <button type="button" role="menuitem" className="ln-menu__item" onClick={() => router.push(`/flashcards/${m.id}/edit`)}>
                  Edit deck
                </button>
              )}
              {EXPORT[m.kind].map((e) => (
                <button
                  key={e.format}
                  type="button"
                  role="menuitem"
                  className="ln-menu__item"
                  onClick={() => {
                    setMenu(false);
                    download(`/api/materials/${m.id}/export?format=${e.format}`);
                  }}
                >
                  Export · {e.label}
                </button>
              ))}
              <button type="button" role="menuitem" className="ln-menu__item mat-danger" onClick={() => (setMenu(false), setConfirm(true))}>
                Delete
              </button>
            </div>
          )}
        </div>
      </div>
      {renaming ? (
        <input
          className="ln-input mat-tile__rename"
          autoFocus
          value={title}
          maxLength={120}
          aria-label="New name"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void rename();
            if (e.key === "Escape") {
              setTitle(m.title);
              setRenaming(false);
            }
          }}
        />
      ) : (
        <h3 className="mat-tile__title">{title}</h3>
      )}
      {m.description && <p className="mat-tile__desc">{m.description}</p>}
      <div className="mat-tile__foot">
        <span className="mat-tile__files">
          {m.sourceFiles.slice(0, 2).map((f) => (
            <span key={f.id} className="ln-chip ln-chip--muted mat-tile__file" title={f.name}>
              {f.name}
            </span>
          ))}
          {m.sourceFiles.length > 2 && <span className="ln-muted">+{m.sourceFiles.length - 2}</span>}
        </span>
        <span className="ln-muted mat-tile__meta">
          {count && `${count} · `}
          {new Date(m.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </span>
      </div>
      {confirm && (
        <div className="ln-scrim" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(false)}>
          <div className="ln-modal" role="dialog" aria-modal="true" aria-labelledby={`del-${m.id}`}>
            <h3 id={`del-${m.id}`}>Delete “{m.title}”?</h3>
            <p>This can&apos;t be undone.{m.kind === "flashcards" ? " Your review history for these cards goes too." : ""}</p>
            <div className="ln-modal__actions">
              <button type="button" className="ln-btn ln-btn--secondary" autoFocus onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="ln-btn ln-btn--danger" onClick={() => void remove()}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
