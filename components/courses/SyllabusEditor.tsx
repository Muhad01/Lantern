"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import {
  GOAL_LABEL,
  LESSON_KIND_ICON,
  LESSON_KIND_LABEL,
  LESSON_KINDS,
  LEVEL_LABEL,
  STYLE_LABEL,
  courseMinutes,
  lessonCount,
  type CourseView,
  type LessonKind,
  type SyllabusLesson,
  type SyllabusUnit,
} from "@/lib/shared/courses";
import CourseCover from "./CourseCover";

const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
type Drag = { kind: "unit"; unit: number } | { kind: "lesson"; unit: number; lesson: number };

/**
 * Spec 11 step 3: the syllabus preview. An editable tree: drag (or ↑↓) to reorder units and
 * lessons, rename, change a lesson's type and length, delete, "regenerate unit", then Create course.
 */
export default function SyllabusEditor({ course, onReload }: { course: CourseView; onReload: () => Promise<void> }) {
  const [units, setUnits] = useState<SyllabusUnit[]>(course.units);
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [regen, setRegen] = useState<{ unitId: string; hint: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = (patch: Record<string, unknown>) => {
    if (timer.current) clearTimeout(timer.current);
    setSaving(true);
    timer.current = setTimeout(async () => {
      const r = await api(`/api/courses/${course.id}`, { method: "PATCH", body: patch });
      setSaving(false);
      if (!r.ok) toast(r.error, "error");
    }, 600);
  };
  const update = (next: SyllabusUnit[]) => {
    setUnits(next);
    if (next.some((u) => u.lessons.length)) persist({ units: next.filter((u) => u.lessons.length) });
  };
  const setUnit = (ui: number, patch: Partial<SyllabusUnit>) => update(units.map((u, i) => (i === ui ? { ...u, ...patch } : u)));
  const setLesson = (ui: number, li: number, patch: Partial<SyllabusLesson>) =>
    setUnit(ui, { lessons: units[ui].lessons.map((l, j) => (j === li ? { ...l, ...patch } : l)) });

  const move = <T,>(list: T[], from: number, to: number) => {
    const next = list.slice();
    const [x] = next.splice(from, 1);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, x);
    return next;
  };
  const dropLesson = (ui: number, li: number) => {
    if (drag?.kind !== "lesson") return;
    const next = units.map((u) => ({ ...u, lessons: u.lessons.slice() }));
    const [l] = next[drag.unit].lessons.splice(drag.lesson, 1);
    next[ui].lessons.splice(li, 0, l);
    update(next);
    setDrag(null);
  };

  const regenerate = async () => {
    if (!regen) return;
    setBusy(regen.unitId);
    const r = await api<{ unit: SyllabusUnit }>(`/api/courses/${course.id}/regenerate`, { body: regen });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    setUnits((us) => us.map((u) => (u.id === regen.unitId ? r.data.unit : u)));
    setRegen(null);
  };

  const create = async () => {
    const clean = units.filter((u) => u.lessons.length);
    if (!clean.length) return toast("Keep at least one lesson.", "error");
    if (timer.current) clearTimeout(timer.current);
    setBusy("create");
    const r = await api(`/api/courses/${course.id}`, {
      method: "PATCH",
      body: { units: clean, title: title.trim() || course.title, description, status: "active" },
    });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    toast("Course created. Lessons are prepared the first time you open them.");
    await onReload();
  };

  const minutes = courseMinutes(units);
  return (
    <div className="page syl">
      <Link className="st-head__back ln-muted" href="/courses">
        ← Your courses
      </Link>
      <header className="syl__head">
        <CourseCover cover={course.cover} className="syl__cover" />
        <div className="syl__meta">
          <span className="ln-label">Syllabus preview</span>
          <input
            className="syl__title"
            value={title}
            maxLength={120}
            aria-label="Course title"
            onChange={(e) => {
              setTitle(e.target.value);
              if (e.target.value.trim()) persist({ title: e.target.value.trim() });
            }}
          />
          <textarea
            className="syl__desc"
            rows={2}
            value={description}
            maxLength={600}
            aria-label="Course description"
            placeholder="What this course covers"
            onChange={(e) => {
              setDescription(e.target.value);
              persist({ description: e.target.value });
            }}
          />
          <div className="ln-row syl__chips">
            <span className="ln-badge ln-badge--neutral">{LEVEL_LABEL[course.level]}</span>
            <span className="ln-badge ln-badge--neutral">{GOAL_LABEL[course.goal]}</span>
            <span className="ln-badge ln-badge--neutral">{course.hoursPerWeek} h/week</span>
            <span className="ln-badge ln-badge--neutral">{STYLE_LABEL[course.style]}</span>
            <span className="ln-muted">
              {units.length} units · {lessonCount(units)} lessons · about {Math.round(minutes / 60)} h
            </span>
          </div>
        </div>
        <div className="syl__actions">
          <span className="ln-muted syl__saved" aria-live="polite">
            {saving ? "Saving…" : "Changes saved"}
          </span>
          <button type="button" className="ln-btn ln-btn--primary" disabled={busy === "create"} onClick={() => void create()}>
            {busy === "create" ? "Creating…" : "Create course"}
          </button>
        </div>
      </header>

      <p className="ln-muted syl__hint">
        Drag units and lessons to reorder (or use ↑ ↓), rename anything, change a lesson&apos;s type or length, or ask Lumi to
        regenerate a unit. Nothing is generated per lesson until you open it.
      </p>

      <ol className="syl__units">
        {units.map((u, ui) => (
          <li
            key={u.id}
            className={`syl__unit${drag?.kind === "unit" && drag.unit === ui ? " is-dragging" : ""}`}
            onDragOver={(e) => drag && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (drag?.kind === "unit") {
                update(move(units, drag.unit, ui));
                setDrag(null);
              } else if (drag?.kind === "lesson" && !u.lessons.length) dropLesson(ui, 0);
            }}
          >
            <div className="syl__unithead">
              <span className="syl__grip" draggable onDragStart={() => setDrag({ kind: "unit", unit: ui })} onDragEnd={() => setDrag(null)} title="Drag to reorder" aria-hidden="true">
                ⋮⋮
              </span>
              <span className="syl__num">Unit {ui + 1}</span>
              <input className="syl__unittitle" value={u.title} maxLength={160} aria-label={`Unit ${ui + 1} title`} onChange={(e) => setUnit(ui, { title: e.target.value })} />
              <span className="syl__tools">
                <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Move unit up" disabled={ui === 0} onClick={() => update(move(units, ui, ui - 1))}>
                  ↑
                </button>
                <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Move unit down" disabled={ui === units.length - 1} onClick={() => update(move(units, ui, ui + 1))}>
                  ↓
                </button>
                <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={busy === u.id} onClick={() => setRegen({ unitId: u.id, hint: "" })}>
                  {busy === u.id ? "Regenerating…" : "↻ Regenerate unit"}
                </button>
                <button
                  type="button"
                  className="ln-iconbtn ln-iconbtn--sm"
                  aria-label={`Delete unit ${ui + 1}`}
                  disabled={units.length === 1}
                  onClick={() => update(units.filter((_, i) => i !== ui))}
                >
                  ×
                </button>
              </span>
            </div>
            {regen?.unitId === u.id && (
              <form
                className="syl__regen"
                onSubmit={(e) => {
                  e.preventDefault();
                  void regenerate();
                }}
              >
                <input
                  className="ln-input"
                  autoFocus
                  placeholder="Optional: what should change? e.g. more practice, less theory"
                  value={regen.hint}
                  maxLength={500}
                  onChange={(e) => setRegen({ ...regen, hint: e.target.value })}
                />
                <button type="submit" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy === u.id}>
                  Regenerate
                </button>
                <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setRegen(null)}>
                  Cancel
                </button>
              </form>
            )}
            {u.summary && <p className="ln-muted syl__summary">{u.summary}</p>}
            <ol className="syl__lessons">
              {u.lessons.map((l, li) => (
                <li
                  key={l.id}
                  className={`syl__lesson${drag?.kind === "lesson" && drag.unit === ui && drag.lesson === li ? " is-dragging" : ""}`}
                  onDragOver={(e) => drag?.kind === "lesson" && e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropLesson(ui, li);
                  }}
                >
                  <span className="syl__grip" draggable onDragStart={() => setDrag({ kind: "lesson", unit: ui, lesson: li })} onDragEnd={() => setDrag(null)} aria-hidden="true" title="Drag to reorder">
                    ⋮⋮
                  </span>
                  <span className="syl__kindicon" aria-hidden="true">
                    {LESSON_KIND_ICON[l.kind]}
                  </span>
                  <div className="syl__lessonbody">
                    <input className="syl__lessontitle" value={l.title} maxLength={160} aria-label="Lesson title" onChange={(e) => setLesson(ui, li, { title: e.target.value })} />
                    {l.objectives.length > 0 && <span className="ln-muted syl__obj">{l.objectives.join(" · ")}</span>}
                  </div>
                  <select className="ln-input syl__kind" value={l.kind} aria-label="Lesson type" onChange={(e) => setLesson(ui, li, { kind: e.target.value as LessonKind })}>
                    {LESSON_KINDS.filter((k) => k !== "pdf" || l.sources.some((s) => s.fileId)).map((k) => (
                      <option key={k} value={k}>
                        {LESSON_KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  <label className="syl__min">
                    <input
                      className="ln-input"
                      type="number"
                      min={5}
                      max={240}
                      step={5}
                      value={l.minutes}
                      aria-label="Minutes"
                      onChange={(e) => setLesson(ui, li, { minutes: Math.max(5, Math.min(240, Number(e.target.value) || 5)) })}
                    />
                    min
                  </label>
                  <span className="syl__tools">
                    <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Move lesson up" disabled={li === 0} onClick={() => setUnit(ui, { lessons: move(u.lessons, li, li - 1) })}>
                      ↑
                    </button>
                    <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Move lesson down" disabled={li === u.lessons.length - 1} onClick={() => setUnit(ui, { lessons: move(u.lessons, li, li + 1) })}>
                      ↓
                    </button>
                    <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label={`Delete lesson ${l.title}`} onClick={() => setUnit(ui, { lessons: u.lessons.filter((_, j) => j !== li) })}>
                      ×
                    </button>
                  </span>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm syl__add"
              onClick={() => setUnit(ui, { lessons: [...u.lessons, { id: newId("l"), title: "New lesson", kind: "whiteboard", objectives: [], minutes: 20, sources: [] }] })}
            >
              + Add a lesson
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="ln-btn ln-btn--secondary"
        onClick={() =>
          update([
            ...units,
            { id: newId("u"), title: "New unit", summary: "", lessons: [{ id: newId("l"), title: "New lesson", kind: "whiteboard", objectives: [], minutes: 20, sources: [] }] },
          ])
        }
      >
        + Add a unit
      </button>
    </div>
  );
}
