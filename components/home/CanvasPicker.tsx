"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { formatBytes, kindForName, MAX_FILES_PER_MESSAGE } from "@/lib/shared/composer";
import type { FileSummary } from "@/lib/shared/me";

type Course = { id: string; name: string; code: string | null };
type CanvasFile = {
  id: string;
  name: string;
  size: number | null;
  contentType: string | null;
  group: string | null;
};

/** "Add from Canvas" (spec 06): courses → modules → files, multi-select import. */
export default function CanvasPicker({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (files: FileSummary[]) => void;
}) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [files, setFiles] = useState<CanvasFile[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const i = await api<{ integrations: { kind: string; status: string }[] }>("/api/integrations");
      const ok = i.ok && i.data.integrations.some((x) => x.kind === "canvas" && x.status === "connected");
      if (!alive) return;
      setConnected(ok);
      if (!ok) return;
      const r = await api<{ courses: Course[] }>("/api/integrations/canvas/courses");
      if (!alive) return;
      if (r.ok) setCourses(r.data.courses);
      else setError(r.error);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function openCourse(c: Course) {
    setCourse(c);
    setFiles(null);
    setPicked(new Set());
    const r = await api<{ files: CanvasFile[] }>(`/api/integrations/canvas/courses/${c.id}`);
    if (r.ok) setFiles(r.data.files);
    else setError(r.error);
  }

  async function importPicked() {
    if (!course) return;
    setBusy(true);
    const r = await api<{ imported: FileSummary[]; failed: { id: string; error: string }[] }>(
      "/api/integrations/canvas/import",
      { body: { courseId: course.id, fileIds: [...picked] } },
    );
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.data.failed.length)
      toast(`${r.data.failed.length} file(s) couldn't be imported: ${r.data.failed[0].error}`, "error");
    if (r.data.imported.length) onImported(r.data.imported);
  }

  const groups = new Map<string, CanvasFile[]>();
  for (const f of files ?? []) groups.set(f.group ?? "Files", [...(groups.get(f.group ?? "Files") ?? []), f]);

  return (
    <Modal open onClose={onClose} title={course ? course.name : "Add from Canvas"} width={600}>
      {connected === null ? (
        <div className="ln-skel" style={{ height: 160 }} aria-busy="true" />
      ) : !connected ? (
        <div className="ln-empty" style={{ padding: 16 }}>
          <h4>Connect Canvas first</h4>
          <p>Add your school&apos;s Canvas address and an access token in Settings › Integrations.</p>
          <Link className="ln-btn ln-btn--primary" href="/settings/integrations" onClick={onClose}>
            Connect Canvas
          </Link>
        </div>
      ) : error ? (
        <div className="ln-banner ln-banner--danger" role="alert">
          {error}
        </div>
      ) : !course ? (
        !courses ? (
          <div className="ln-skel" style={{ height: 160 }} aria-busy="true" />
        ) : !courses.length ? (
          <p className="ln-muted">No active courses found.</p>
        ) : (
          <ul className="kb-list">
            {courses.map((c) => (
              <li key={c.id}>
                <button type="button" className="kb-row canvas-course" onClick={() => openCourse(c)}>
                  <span className="kb-row__body">
                    <b>{c.name}</b>
                    {c.code && <span className="ln-muted">{c.code}</span>}
                  </span>
                  <span aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="auth-form">
          <button
            type="button"
            className="link-button ln-link"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setCourse(null)}
          >
            ‹ All courses
          </button>
          {!files ? (
            <div className="ln-skel" style={{ height: 160 }} aria-busy="true" />
          ) : !files.length ? (
            <p className="ln-muted">This course has no files you can access.</p>
          ) : (
            <div className="kb-list">
              {[...groups].map(([group, list]) => (
                <div key={group}>
                  <span className="ln-label">{group}</span>
                  {list.map((f) => {
                    const supported = Boolean(kindForName(f.name));
                    return (
                      <label key={f.id} className="kb-row" aria-disabled={!supported}>
                        <input
                          type="checkbox"
                          disabled={!supported}
                          checked={picked.has(f.id)}
                          onChange={() =>
                            setPicked((s) => {
                              const n = new Set(s);
                              if (n.has(f.id)) n.delete(f.id);
                              else if (n.size < MAX_FILES_PER_MESSAGE) n.add(f.id);
                              return n;
                            })
                          }
                        />
                        <span className="kb-row__body">
                          <b>{f.name}</b>
                          <span className="ln-muted">
                            {supported ? (f.size ? formatBytes(f.size) : "File") : "Not a supported type"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          <div className="set-modal-actions">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--primary"
              disabled={!picked.size || busy}
              onClick={importPicked}
            >
              {busy && <span className="ln-spin" aria-hidden="true" />}
              Import {picked.size || ""}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
