"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { FILE_KINDS, formatBytes } from "@/lib/shared/composer";
import type { FileSummary } from "@/lib/shared/me";

/** "Add from Knowledge Base": pick files you've uploaded before. */
export default function KbPicker({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (files: FileSummary[]) => void;
}) {
  const [files, setFiles] = useState<FileSummary[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    void api<{ files: FileSummary[] }>("/api/files").then((r) => alive && setFiles(r.ok ? r.data.files : []));
    return () => {
      alive = false;
    };
  }, []);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal open onClose={onClose} title="Add from your files">
      {!files ? (
        <div className="ln-skel" style={{ height: 160 }} aria-busy="true" />
      ) : !files.length ? (
        <div className="ln-empty" style={{ padding: 16 }}>
          <h4>No files yet</h4>
          <p>Upload a lecture file with “Add files” and it will show up here next time.</p>
          <Link className="ln-link" href="/files" onClick={onClose}>
            Open the knowledge base
          </Link>
        </div>
      ) : (
        <div className="auth-form">
          <ul className="kb-list">
            {files.map((f) => (
              <li key={f.id}>
                <label className="kb-row">
                  <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />
                  <span
                    className={`ln-file__tile ln-file__tile--${FILE_KINDS[f.kind].tile}`}
                    aria-hidden="true"
                  >
                    {FILE_KINDS[f.kind].label.slice(0, 4)}
                  </span>
                  <span className="kb-row__body">
                    <b>{f.name}</b>
                    <span className="ln-muted">
                      {FILE_KINDS[f.kind].label} · {formatBytes(f.sizeBytes)} ·{" "}
                      {new Date(f.createdAt).toLocaleDateString()}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="set-modal-actions">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--primary"
              disabled={!selected.size}
              onClick={() => onPick(files.filter((f) => selected.has(f.id)))}
            >
              Attach {selected.size || ""}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
