"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { refreshActivities } from "@/lib/client/activities";
import { toast } from "@/lib/client/toast";
import { HISTORY_FILTERS, type HistoryFilter, type HistoryKind, type HistoryRow } from "@/lib/shared/memory";

const ICON: Record<HistoryKind, React.ReactNode> = {
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  pdf: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6" />
    </>
  ),
  whiteboard: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  course: (
    <>
      <path d="m12 2 10 5-10 5L2 7z" />
      <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
    </>
  ),
  material: (
    <>
      <rect x="3" y="5" width="14" height="14" rx="2" />
      <path d="M7 3h12a2 2 0 0 1 2 2v12" />
    </>
  ),
};

const KIND_LABEL: Record<HistoryKind, string> = {
  chat: "Chat",
  pdf: "PDF session",
  whiteboard: "Whiteboard",
  course: "Course",
  material: "Material",
};

/** Where rename/delete go for each kind (existing per-kind APIs). */
const itemUrl = (r: HistoryRow) =>
  r.kind === "course" ? `/api/courses/${r.id}` : r.kind === "material" ? `/api/materials/${r.id}` : `/api/activities/${r.id}`;

function group(date: string): string {
  const d = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = (today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000;
  return diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7 ? "Last 7 days" : "Older";
}

async function exportItems(rows: HistoryRow[]) {
  const res = await fetch("/api/history/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: rows.map((r) => ({ kind: r.kind, id: r.id })) }),
    credentials: "same-origin",
  }).catch(() => null);
  if (!res?.ok) return toast(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Export failed.", "error");
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "lantern-export";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function Row({
  row,
  selected,
  onSelect,
  onChanged,
  onDeleted,
}: {
  row: HistoryRow;
  selected: boolean;
  onSelect: (v: boolean) => void;
  onChanged: (r: HistoryRow) => void;
  onDeleted: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(row.title);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    // Keyboard: focus the first item on open, Escape closes and returns focus to the ⋯ button,
    // arrow keys move between items.
    const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    items()[0]?.focus();
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        menuRef.current?.querySelector<HTMLElement>("button")?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLElement);
      list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
    };
    document.addEventListener("mousedown", close);
    menuRef.current?.addEventListener("keydown", keys);
    const el = menuRef.current;
    return () => {
      document.removeEventListener("mousedown", close);
      el?.removeEventListener("keydown", keys);
    };
  }, [menu]);
  const isActivity = row.kind === "chat" || row.kind === "pdf" || row.kind === "whiteboard";

  const rename = async () => {
    setRenaming(false);
    const t = title.trim();
    if (!t || t === row.title) return setTitle(row.title);
    const r = await api(itemUrl(row), { method: "PATCH", body: { title: t } });
    if (!r.ok) return toast(r.error, "error");
    onChanged({ ...row, title: t });
    if (isActivity) void refreshActivities();
  };
  const pin = async () => {
    setMenu(false);
    const r = await api(itemUrl(row), { method: "PATCH", body: { pinned: !row.pinned } });
    if (!r.ok) return toast(r.error, "error");
    onChanged({ ...row, pinned: !row.pinned });
    void refreshActivities();
  };
  const remove = async () => {
    setMenu(false);
    if (!confirm(`Delete "${row.title}"? This can't be undone.`)) return;
    const r = await api(itemUrl(row), { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    onDeleted();
    if (isActivity) void refreshActivities();
  };
  const revoke = async () => {
    setMenu(false);
    if (!row.link) return;
    const url = row.link.kind === "share" ? `/api/conversations/${row.id}/share` : `/api/sessions/${row.id}/replay`;
    const r = await api(url, { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    onChanged({ ...row, link: null });
    toast("Link revoked. It no longer works for anyone.");
  };

  return (
    <div className={`hist-row${selected ? " is-selected" : ""}`}>
      <input type="checkbox" aria-label={`Select ${row.title}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} />
      <span className="ln-tile hist-row__tile" aria-hidden="true">
        <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16">
          {ICON[row.kind]}
        </svg>
      </span>
      <div className="hist-row__body">
        {renaming ? (
          <input
            className="ln-input ln-input--sm"
            value={title}
            autoFocus
            maxLength={120}
            aria-label="New title"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void rename()}
            onKeyDown={(e) => {
              if (e.key === "Enter") void rename();
              if (e.key === "Escape") {
                setRenaming(false);
                setTitle(row.title);
              }
            }}
          />
        ) : (
          <Link className="plain hist-row__title" href={row.href}>
            {row.pinned && <span aria-label="Pinned">📌 </span>}
            {row.title}
            {row.link && (
              <span className="hist-row__link" title={`Public ${row.link.kind} link is on`} aria-label="Has a public link">
                {" "}
                🔗
              </span>
            )}
          </Link>
        )}
        <span className="ln-muted hist-row__preview">
          {row.subkind && row.kind === "material" ? `${row.subkind.replace("_", " ")} · ` : `${KIND_LABEL[row.kind]} · `}
          {row.preview || "No preview"}
        </span>
      </div>
      {row.files.slice(0, 2).map((f) => (
        <span key={f} className="ln-chip ln-chip--muted hist-row__file" title={f}>
          {f}
        </span>
      ))}
      {row.files.length > 2 && <span className="ln-muted hist-row__more">+{row.files.length - 2}</span>}
      {row.minutes != null && <span className="ln-badge ln-badge--neutral">{row.minutes} min</span>}
      <span className="ln-muted hist-row__date">
        {group(row.date) === "Today"
          ? new Date(row.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
          : new Date(row.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
      </span>
      <div className="hist-menu" ref={menuRef}>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" aria-label={`More actions for ${row.title}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          ⋯
        </button>
        {menu && (
          <div className="hist-menu__list" role="menu">
            <Link role="menuitem" href={row.href}>
              Open
            </Link>
            <button type="button" role="menuitem" onClick={() => (setMenu(false), setRenaming(true))}>
              Rename
            </button>
            {isActivity && (
              <button type="button" role="menuitem" onClick={() => void pin()}>
                {row.pinned ? "Unpin" : "Pin"}
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => (setMenu(false), void exportItems([row]))}>
              Export
            </button>
            {row.link && (
              <button type="button" role="menuitem" onClick={() => void revoke()}>
                Revoke link
              </button>
            )}
            <button type="button" role="menuitem" className="is-danger" onClick={() => void remove()}>
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Spec 13 History: search, filters, date range, grouped rows with actions and bulk delete/export. */
export default function HistoryScreen() {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState<HistoryFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const p = new URLSearchParams({ type });
    if (q.trim()) p.set("q", q.trim());
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    const r = await api<{ rows: HistoryRow[] }>(`/api/history?${p}`);
    if (r.ok) setRows(r.data.rows);
    else toast(r.error, "error");
  }, [q, type, from, to]);
  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const key = (r: HistoryRow) => `${r.kind}:${r.id}`;
  const chosen = rows?.filter((r) => selected.has(key(r))) ?? [];
  const bulkDelete = async () => {
    if (!confirm(`Delete ${chosen.length} item${chosen.length === 1 ? "" : "s"}? This can't be undone.`)) return;
    const results = await Promise.all(chosen.map((r) => api(itemUrl(r), { method: "DELETE" })));
    const failed = results.filter((r) => !r.ok).length;
    toast(failed ? `${failed} couldn't be deleted` : `Deleted ${chosen.length}`, failed ? "error" : "success");
    setSelected(new Set());
    void refreshActivities();
    void load();
  };

  const groups = new Map<string, HistoryRow[]>();
  for (const r of rows ?? []) {
    const g = group(r.date);
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const filtered = Boolean(q.trim() || type !== "all" || from || to);

  return (
    <div className="page hist">
      <h1 className="h-title">History</h1>
      <label className="search">
        <span style={{ position: "absolute", left: "-9999px" }}>Search history</span>
        <input placeholder="Search chats, sessions, courses and materials" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="hist-filters">
        {HISTORY_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`ln-chip ${type === f.id ? "ln-chip--selected" : "ln-chip--muted"}`}
            aria-pressed={type === f.id}
            onClick={() => setType(f.id)}
          >
            {f.label}
          </button>
        ))}
        <span className="hist-range">
          <input className="ln-input ln-input--sm" type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          <span className="ln-muted">to</span>
          <input className="ln-input ln-input--sm" type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          {(from || to) && (
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => (setFrom(""), setTo(""))}>
              Clear
            </button>
          )}
        </span>
      </div>

      {chosen.length > 0 && (
        <div className="hist-bulk">
          <b>{chosen.length} selected</b>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => void exportItems(chosen)}>
            Export
          </button>
          <button type="button" className="ln-btn ln-btn--danger ln-btn--sm" onClick={() => void bulkDelete()}>
            Delete
          </button>
          <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setSelected(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {!rows ? (
        <div className="hist-skel" aria-busy="true" aria-label="Loading history">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="hist-row">
              <div className="ln-skel" style={{ width: 36, height: 36, borderRadius: 10 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="ln-skel" style={{ height: 14, width: "50%" }} />
                <div className="ln-skel" style={{ height: 12, width: "30%" }} />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="ln-card">
          {filtered ? (
            <p style={{ margin: 0 }}>Nothing matches. Try other words or filters.</p>
          ) : (
            <p style={{ margin: 0 }}>
              No conversations yet. Ask anything on <Link className="ln-link" href="/home">Home</Link> to get started.
            </p>
          )}
        </div>
      ) : (
        ["Today", "Yesterday", "Last 7 days", "Older"]
          .filter((g) => groups.has(g))
          .map((g) => (
            <section key={g} className="hist-group" aria-label={g}>
              <div className="ln-label">{g}</div>
              {groups.get(g)!.map((r) => (
                <Row
                  key={key(r)}
                  row={r}
                  selected={selected.has(key(r))}
                  onSelect={(v) =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (v) n.add(key(r));
                      else n.delete(key(r));
                      return n;
                    })
                  }
                  onChanged={(n) => setRows((rs) => rs && rs.map((x) => (key(x) === key(n) ? n : x)))}
                  onDeleted={() => setRows((rs) => rs && rs.filter((x) => key(x) !== key(r)))}
                />
              ))}
            </section>
          ))
      )}
    </div>
  );
}
