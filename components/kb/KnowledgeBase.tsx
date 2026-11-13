"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { useUploads } from "@/lib/client/uploads";
import { ACCEPT_ATTR, FILE_KINDS, formatBytes } from "@/lib/shared/composer";
import type { FileSummary, Subject } from "@/lib/shared/me";
import FileStatus from "./FileStatus";

type SubjectsState = { subjects: Subject[]; total: number; unfiled: number };
type Filter = "all" | "none" | string;

/** Knowledge Base screen `/files` (spec 06 v1.1). */
export default function KnowledgeBase() {
  const [filter, setFilter] = useState<Filter>("all");
  const [files, setFiles] = useState<FileSummary[] | null>(null);
  const [subjects, setSubjects] = useState<SubjectsState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploads = useUploads();

  const load = useCallback(async () => {
    const q = filter === "all" ? "" : `?subject=${filter}`;
    const [f, s] = await Promise.all([
      api<{ files: FileSummary[] }>(`/api/files${q}`),
      api<SubjectsState>("/api/subjects"),
    ]);
    if (f.ok) setFiles(f.data.files);
    if (s.ok) setSubjects(s.data);
  }, [filter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  // Poll while anything is uploading or processing.
  const busy = uploads.uploading || files?.some((f) => f.status === "uploaded" || f.status === "processing");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [busy, load]);

  // New uploads land in the table as soon as they're stored.
  const doneKeys = uploads.items
    .filter((i) => i.status === "done")
    .map((i) => i.key)
    .join();
  useEffect(() => {
    if (doneKeys) void Promise.resolve().then(load);
  }, [doneKeys, load]);
  const uploadErrors = uploads.items.filter((i) => i.status === "error");

  function upload(list: FileList | File[]) {
    uploads.add(list, filter !== "all" && filter !== "none" ? filter : null);
  }

  async function bulk(action: "move" | "reindex" | "delete", subjectId?: string | null) {
    const ids = [...selected];
    if (
      action === "delete" &&
      !confirm(
        `Delete ${ids.length} file${ids.length > 1 ? "s" : ""}? Conversations that used them keep their messages.`,
      )
    )
      return;
    const r = await api("/api/files/bulk", { body: { ids, action, subjectId } });
    if (!r.ok) return toast(r.error, "error");
    toast(action === "delete" ? "Deleted" : action === "move" ? "Moved" : "Re-indexing");
    setSelected(new Set());
    await load();
  }

  async function newSubject() {
    const name = prompt("Name the subject (e.g. HCI, Linear Algebra)")?.trim();
    if (!name) return;
    const r = await api("/api/subjects", { body: { name } });
    if (!r.ok) return toast(r.error, "error");
    await load();
  }

  const all = files ?? [];
  const allChecked = all.length > 0 && all.every((f) => selected.has(f.id));

  return (
    <div
      className="page kb"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={ACCEPT_ATTR}
        onChange={(e) => {
          if (e.target.files) upload(e.target.files);
          e.target.value = "";
        }}
      />

      <aside className="kb-side" aria-label="Subjects">
        <span className="ln-label">Subjects</span>
        <button
          type="button"
          className="ln-nav"
          aria-current={filter === "all" ? "page" : undefined}
          onClick={() => setFilter("all")}
        >
          All files <span className="kb-count">{subjects?.total ?? ""}</span>
        </button>
        {subjects?.subjects.map((s) => (
          <SubjectRow
            key={s.id}
            s={s}
            active={filter === s.id}
            onPick={() => setFilter(s.id)}
            onChanged={load}
          />
        ))}
        <button
          type="button"
          className="ln-nav"
          aria-current={filter === "none" ? "page" : undefined}
          onClick={() => setFilter("none")}
        >
          Unfiled <span className="kb-count">{subjects?.unfiled ?? ""}</span>
        </button>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm kb-new" onClick={newSubject}>
          <Icon name="plus" size={14} /> New subject
        </button>
      </aside>

      <section className="kb-main">
        <div className="kb-head">
          <div>
            <h1 className="h-title">Knowledge base</h1>
            <p className="ln-muted" style={{ margin: 0 }}>
              Lecture files Lumi can search and cite, page by page.
            </p>
          </div>
          <button type="button" className="ln-btn ln-btn--primary" onClick={() => fileInput.current?.click()}>
            <Icon name="plus" size={16} /> Upload files
          </button>
        </div>

        {uploadErrors.length > 0 && (
          <div className="ln-banner ln-banner--danger" role="alert">
            <span style={{ flex: 1 }}>{uploadErrors.map((u) => `${u.name}: ${u.error}`).join(" · ")}</span>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={uploads.clear}>
              Dismiss
            </button>
          </div>
        )}

        {selected.size > 0 && (
          <div className="kb-bulk" role="toolbar" aria-label="Selected files">
            <b>{selected.size} selected</b>
            <label className="sr-only" htmlFor="kb-move">
              Move to subject
            </label>
            <select
              id="kb-move"
              className="ln-chip ln-chip--muted"
              value=""
              onChange={(e) => bulk("move", e.target.value === "none" ? null : e.target.value)}
            >
              <option value="" disabled>
                Move to…
              </option>
              <option value="none">Unfiled</option>
              {subjects?.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ln-btn ln-btn--secondary ln-btn--sm"
              onClick={() => bulk("reindex")}
            >
              Re-index
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm set-remove"
              onClick={() => bulk("delete")}
            >
              Delete
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </button>
          </div>
        )}

        {!files ? (
          <div className="ln-skel" style={{ height: 240 }} aria-busy="true" />
        ) : !files.length && !uploads.uploading ? (
          <button type="button" className="kb-empty" onClick={() => fileInput.current?.click()}>
            <Icon name="files" size={28} />
            <b>Drop your first lecture file</b>
            <span className="ln-muted">
              PDF, PowerPoint, Word, notes, images, audio or video recordings. Up to 100 MB each.
            </span>
          </button>
        ) : (
          <div className="kb-tablewrap">
            <table className="tbl kb-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={allChecked}
                      onChange={() => setSelected(allChecked ? new Set() : new Set(all.map((f) => f.id)))}
                    />
                  </th>
                  <th>Name</th>
                  <th>Pages</th>
                  <th>Status</th>
                  <th>Subject</th>
                  <th>Used in</th>
                  <th>Added</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {uploads.items
                  .filter((u) => u.status === "uploading")
                  .map((u) => (
                    <tr key={u.key} className="kb-row--uploading">
                      <td />
                      <td>
                        <span className="kb-name">
                          <span className="ln-file__tile ln-file__tile--doc" aria-hidden="true">
                            ↑
                          </span>
                          {u.name}
                        </span>
                      </td>
                      <td>—</td>
                      <td>
                        <span className="kb-status__text">Uploading {Math.round(u.progress * 100)}%</span>
                      </td>
                      <td colSpan={4} />
                    </tr>
                  ))}
                {files.map((f) => (
                  <FileRow
                    key={f.id}
                    f={f}
                    subjects={subjects?.subjects ?? []}
                    checked={selected.has(f.id)}
                    onCheck={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(f.id)) n.delete(f.id);
                        else n.add(f.id);
                        return n;
                      })
                    }
                    onChanged={load}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dragging && (
        <div className="kb-drop" aria-hidden="true">
          <Icon name="plus" size={28} />
          Drop files to upload
        </div>
      )}
    </div>
  );
}

function SubjectRow({
  s,
  active,
  onPick,
  onChanged,
}: {
  s: Subject;
  active: boolean;
  onPick: () => void;
  onChanged: () => void;
}) {
  async function rename() {
    const name = prompt("Rename subject", s.name)?.trim();
    if (!name || name === s.name) return;
    const r = await api(`/api/subjects/${s.id}`, { method: "PATCH", body: { name } });
    if (!r.ok) toast(r.error, "error");
    onChanged();
  }
  async function remove() {
    if (!confirm(`Delete the subject "${s.name}"? Its files stay, unfiled.`)) return;
    const r = await api(`/api/subjects/${s.id}`, { method: "DELETE" });
    if (!r.ok) toast(r.error, "error");
    onChanged();
  }
  return (
    <div className="kb-subject">
      <button type="button" className="ln-nav" aria-current={active ? "page" : undefined} onClick={onPick}>
        {s.name} <span className="kb-count">{s.fileCount}</span>
      </button>
      <span className="kb-subject__acts">
        <button type="button" aria-label={`Rename ${s.name}`} onClick={rename}>
          <Icon name="edit" size={13} />
        </button>
        <button type="button" aria-label={`Delete ${s.name}`} onClick={remove}>
          <Icon name="trash" size={13} />
        </button>
      </span>
    </div>
  );
}

function FileRow({
  f,
  subjects,
  checked,
  onCheck,
  onChanged,
}: {
  f: FileSummary;
  subjects: Subject[];
  checked: boolean;
  onCheck: () => void;
  onChanged: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLTableCellElement>(null);
  const close = useCallback(() => setMenu(false), []);
  useDismiss(menu, close, root);
  const kind = FILE_KINDS[f.kind];

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, msg?: string) => {
    close();
    const r = await fn();
    if (!r.ok) toast((r as { error: string }).error, "error");
    else if (msg) toast(msg);
    onChanged();
  };

  return (
    <tr data-checked={checked || undefined}>
      <td>
        <input type="checkbox" aria-label={`Select ${f.name}`} checked={checked} onChange={onCheck} />
      </td>
      <td>
        <Link className="kb-name plain" href={`/files/${f.id}`}>
          <span className={`ln-file__tile ln-file__tile--${kind.tile}`} aria-hidden="true">
            {kind.label.slice(0, 4)}
          </span>
          <span className="kb-name__text">
            <b>{f.name}</b>
            <span className="ln-muted">{formatBytes(f.sizeBytes)}</span>
          </span>
        </Link>
      </td>
      <td>{f.pageCount ?? "—"}</td>
      <td>
        <FileStatus f={f} onRetry={() => act(() => api(`/api/files/${f.id}/retry`, { body: {} }))} />
      </td>
      <td>{subjects.find((s) => s.id === f.subjectId)?.name ?? <span className="ln-muted">—</span>}</td>
      <td>{f.usedIn ? `${f.usedIn} chat${f.usedIn > 1 ? "s" : ""}` : <span className="ln-muted">—</span>}</td>
      <td className="ln-muted">{new Date(f.createdAt).toLocaleDateString()}</td>
      <td ref={root} className="kb-menu-cell">
        <button
          type="button"
          className="ln-btn ln-btn--ghost ln-btn--sm"
          aria-label={`Actions for ${f.name}`}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
        >
          <Icon name="more" size={16} />
        </button>
        {menu && (
          <div className="ln-menu kb-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              className="ln-menu__item"
              onClick={() => {
                const name = prompt("Rename file", f.name)?.trim();
                if (name && name !== f.name)
                  void act(() => api(`/api/files/${f.id}`, { method: "PATCH", body: { name } }));
                else close();
              }}
            >
              Rename
            </button>
            <label className="ln-menu__item kb-menu__move">
              Move to
              <select
                className="ln-input"
                value={f.subjectId ?? ""}
                onChange={(e) =>
                  act(() =>
                    api(`/api/files/${f.id}`, {
                      method: "PATCH",
                      body: { subjectId: e.target.value || null },
                    }),
                  )
                }
              >
                <option value="">Unfiled</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {f.status === "ready" && (
              <button
                type="button"
                role="menuitem"
                className="ln-menu__item"
                onClick={() => act(() => api("/api/files/reindex", { body: { ids: [f.id] } }), "Re-indexing")}
              >
                Re-index
              </button>
            )}
            {f.status === "failed" && (
              <button
                type="button"
                role="menuitem"
                className="ln-menu__item"
                onClick={() => act(() => api(`/api/files/${f.id}/retry`, { body: {} }))}
              >
                Retry
              </button>
            )}
            <a
              role="menuitem"
              className="ln-menu__item plain"
              href={`/api/files/${f.id}/raw`}
              target="_blank"
              rel="noreferrer"
              onClick={close}
            >
              Open original
            </a>
            <button
              type="button"
              role="menuitem"
              className="ln-menu__item set-remove"
              onClick={() => {
                if (confirm(`Delete "${f.name}"?`))
                  void act(() => api(`/api/files/${f.id}?force=1`, { method: "DELETE" }), "Deleted");
                else close();
              }}
            >
              {f.status === "failed" ? "Remove" : "Delete"}
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
