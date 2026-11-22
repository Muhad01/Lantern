"use client";

import { useRef, useState } from "react";
import { Modal, useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { download } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import { useMe } from "@/lib/client/me";
import { CATEGORIES, type CourseSummary } from "@/lib/shared/courses";

const COURSES_REPO = (process.env.NEXT_PUBLIC_COURSES_REPO_URL || "").replace(/\/+$/, "");

/**
 * The course ⋯ menu (spec 11 course management): Rename, Archive / Restore, Reset progress,
 * Export template, Publish to Community, Delete.
 */
export default function CourseMenu({
  course,
  onChanged,
  onDeleted,
  onRename,
  align = "right",
}: {
  course: Pick<CourseSummary, "id" | "title" | "status" | "lessons">;
  onChanged: () => void;
  onDeleted: () => void;
  /** Start renaming (the card or header shows an input). */
  onRename: () => void;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<"reset" | "delete" | null>(null);
  const [publish, setPublish] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), root);
  const ready = course.status === "active" || course.status === "archived" || course.status === "draft";

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    const r = await fn();
    if (!r.ok) return toast(r.error ?? "Something went wrong.", "error");
    toast(done);
    onChanged();
  };
  const item = (label: string, onClick: () => void, danger = false, disabled = false) => (
    <button
      type="button"
      role="menuitem"
      className={`ln-menu__item${danger ? " mat-danger" : ""}`}
      disabled={disabled}
      onClick={() => {
        setOpen(false);
        onClick();
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="cm" ref={root}>
      <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label={`More for ${course.title}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        ⋯
      </button>
      {open && (
        <div className={`ln-menu cm__pop cm__pop--${align}`} role="menu">
          {item("Rename", onRename)}
          {course.status === "archived"
            ? item("Restore", () => void act(() => api(`/api/courses/${course.id}`, { method: "PATCH", body: { status: "active" } }), "Restored."))
            : item(
                "Archive",
                () => void act(() => api(`/api/courses/${course.id}`, { method: "PATCH", body: { status: "archived" } }), "Archived. Find it under Archived."),
                false,
                course.status !== "active",
              )}
          {item("Reset progress", () => setConfirm("reset"), false, course.status !== "active" && course.status !== "archived")}
          {item("Export template", () => download(`/api/courses/${course.id}/template`), false, !ready || !course.lessons)}
          {item("Publish to Community", () => setPublish(true), false, !ready || !course.lessons)}
          {item("Delete", () => setConfirm("delete"), true)}
        </div>
      )}
      {confirm && (
        <div className="ln-scrim" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="ln-modal" role="dialog" aria-modal="true" aria-labelledby={`cm-${course.id}`}>
            <h3 id={`cm-${course.id}`}>{confirm === "reset" ? "Reset your progress?" : `Delete “${course.title}”?`}</h3>
            <p>
              {confirm === "reset"
                ? "Every lesson is marked not done. Lessons already prepared stay, so you won't wait for them again."
                : "The course and your progress go. Lessons it opened stay in your History, and its quizzes stay in Materials."}
            </p>
            <div className="ln-modal__actions">
              <button type="button" className="ln-btn ln-btn--secondary" autoFocus onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`ln-btn ${confirm === "delete" ? "ln-btn--danger" : "ln-btn--primary"}`}
                onClick={() => {
                  const what = confirm;
                  setConfirm(null);
                  if (what === "reset") void act(() => api(`/api/courses/${course.id}/reset`, { method: "POST" }), "Progress reset.");
                  else
                    void api(`/api/courses/${course.id}`, { method: "DELETE" }).then((r) => {
                      if (!r.ok) return toast(r.error, "error");
                      toast("Deleted.");
                      onDeleted();
                    });
                }}
              >
                {confirm === "reset" ? "Reset" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
      {publish && <PublishModal courseId={course.id} title={course.title} onClose={() => setPublish(false)} />}
    </div>
  );
}

/** Spec 11 community publishing, option A: export the template JSON and open a PR to the course repo. */
function PublishModal({ courseId, title, onClose }: { courseId: string; title: string; onClose: () => void }) {
  const me = useMe();
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [publisher, setPublisher] = useState(me?.fullName.split(" ")[0] ?? "");
  const [busy, setBusy] = useState(false);
  const url = `/api/courses/${courseId}/template?category=${encodeURIComponent(category)}&publisher=${encodeURIComponent(publisher.trim() || "Community")}`;

  const openPr = async () => {
    setBusy(true);
    const res = await fetch(url, { credentials: "same-origin" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast("Couldn't build the template.", "error");
    const body = await res.text();
    const slug = (JSON.parse(body) as { id: string }).id;
    const base = `${COURSES_REPO}/new/main?filename=${encodeURIComponent(`courses/${slug}.json`)}`;
    // GitHub prefills short files from the URL; long ones are pasted from the clipboard.
    const prefill = `${base}&value=${encodeURIComponent(body)}`;
    if (prefill.length < 7500) window.open(prefill, "_blank", "noopener");
    else {
      await navigator.clipboard.writeText(body).catch(() => {});
      toast("The template is on your clipboard: paste it into the new file on GitHub.", "info", 6000);
      window.open(base, "_blank", "noopener");
    }
  };

  return (
    <Modal open onClose={onClose} title="Publish to Community" width={540}>
      <div className="setup">
        <p className="ln-muted" style={{ margin: 0 }}>
          Share <b>{title}</b> as a course template: the syllabus only. Your files, notes and progress are never included.
          Community courses are added by pull request, so others can review them first.
        </p>
        <label className="setup__field">
          <span className="setup__label">Category</span>
          <select className="ln-input" style={{ width: 230, height: 36 }} value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="setup__field">
          <span className="setup__label">Publisher name</span>
          <input className="ln-input" style={{ width: 230, height: 36 }} maxLength={80} value={publisher} onChange={(e) => setPublisher(e.target.value)} />
        </label>
        <ol className="cm__steps">
          <li>Download the template JSON.</li>
          <li>
            Open a pull request adding it to the <code>courses/</code> folder of {COURSES_REPO ? <a href={COURSES_REPO} target="_blank" rel="noreferrer">the community course repo</a> : "the community course repo"}.
          </li>
          <li>Once merged, it shows up in Marketplace › Community.</li>
        </ol>
        <div className="ln-modal__actions">
          <button type="button" className="ln-btn ln-btn--secondary" onClick={() => download(url)}>
            Download JSON
          </button>
          {COURSES_REPO && (
            <button type="button" className="ln-btn ln-btn--primary" disabled={busy} onClick={() => void openPr()}>
              Open a pull request
            </button>
          )}
        </div>
        {!COURSES_REPO && (
          <span className="ln-muted setup__hint">
            Set NEXT_PUBLIC_COURSES_REPO_URL on this server to get a one-click pull request link.
          </span>
        )}
      </div>
    </Modal>
  );
}
