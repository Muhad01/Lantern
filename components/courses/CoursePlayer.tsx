"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import Markdown from "@/components/chat/Markdown";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import {
  LESSON_KIND_ICON,
  LESSON_KIND_LABEL,
  unitQuizKey,
  type CourseView,
  type LessonState,
  type SyllabusLesson,
  type SyllabusUnit,
} from "@/lib/shared/courses";
import CourseMenu from "./CourseMenu";

type Item = { key: string; unit: SyllabusUnit; unitIndex: number; lesson: SyllabusLesson | null };

/**
 * `/courses/[id]` player (spec 11): the unit/lesson tree with completion checks on the left, the
 * lesson in the middle (a whiteboard/PDF session, a reading, a project or a quiz, prepared on first
 * open), a progress bar, end-of-unit quizzes and the rating prompt.
 */
export default function CoursePlayer({ course, onReload }: { course: CourseView; onReload: () => Promise<void> }) {
  const router = useRouter();
  const params = useSearchParams();
  const items: Item[] = course.units.flatMap((unit, unitIndex) => [
    ...unit.lessons.map((lesson) => ({ key: lesson.id, unit, unitIndex, lesson })),
    { key: unitQuizKey(unit.id), unit, unitIndex, lesson: null },
  ]);
  const done = (key: string) => Boolean(course.lessons_[key]?.completedAt);
  const firstOpen = items.find((i) => i.lesson && !done(i.key))?.key ?? items[0]?.key;
  const wanted = params.get("lesson");
  const [current, setCurrent] = useState<string>(
    items.some((i) => i.key === wanted) ? wanted! : course.lastLessonId && items.some((i) => i.key === course.lastLessonId) ? course.lastLessonId : firstOpen,
  );
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(course.title);
  const [navOpen, setNavOpen] = useState(false);
  const item = items.find((i) => i.key === current) ?? items[0];
  const index = items.indexOf(item);

  const select = (key: string) => {
    setCurrent(key);
    setNavOpen(false);
    router.replace(`/courses/${course.id}?lesson=${encodeURIComponent(key)}`, { scroll: false });
  };
  const rename = async () => {
    setRenaming(false);
    const t = title.trim();
    if (!t || t === course.title) return setTitle(course.title);
    const r = await api(`/api/courses/${course.id}`, { method: "PATCH", body: { title: t } });
    if (!r.ok) {
      setTitle(course.title);
      toast(r.error, "error");
    }
  };

  const unitDone = (u: SyllabusUnit) => u.lessons.every((l) => done(l.id));
  const showRating = course.rating?.canRate && !course.rating.mine && item && unitDone(item.unit);

  return (
    <div className="cp">
      <header className="cp__head">
        <Link className="st-head__back ln-muted" href="/courses">
          ← Your courses
        </Link>
        <div className="cp__titlerow">
          <button type="button" className="ln-iconbtn ln-iconbtn--sm cp__navtoggle" aria-label="Lessons" aria-expanded={navOpen} onClick={() => setNavOpen((o) => !o)}>
            ☰
          </button>
          {renaming ? (
            <input
              className="ln-input cp__titleinput"
              autoFocus
              value={title}
              maxLength={120}
              aria-label="Course name"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => void rename()}
              onKeyDown={(e) => e.key === "Enter" && void rename()}
            />
          ) : (
            <h1 className="h-title cp__title">{title}</h1>
          )}
          {course.status === "archived" && <span className="ln-badge ln-badge--neutral">Archived</span>}
          <CourseMenu course={{ ...course, title }} onChanged={() => void onReload()} onDeleted={() => router.push("/courses")} onRename={() => setRenaming(true)} />
        </div>
        <div className="cp__progress">
          <div className="ln-progress">
            <i style={{ width: `${course.progress}%` }} />
          </div>
          <span className="ln-muted">
            {course.completed}/{course.lessons} lessons · {course.progress}%
          </span>
        </div>
      </header>

      {course.completedAt && (
        <div className="ln-banner cp__done" role="status">
          🎉 You finished this course. Retake any lesson, or try the end-of-unit quizzes again to check what stuck.
        </div>
      )}

      <div className="cp__body">
        <nav className={`cp__tree${navOpen ? " is-open" : ""}`} aria-label="Course lessons">
          {course.units.map((u, ui) => {
            const n = u.lessons.filter((l) => done(l.id)).length;
            return (
              <section key={u.id} className="cp__unit">
                <div className="cp__unithead">
                  <span className="ln-label">Unit {ui + 1}</span>
                  <span className="ln-muted cp__unitcount">
                    {n}/{u.lessons.length}
                  </span>
                </div>
                <b className="cp__unittitle">{u.title}</b>
                <ol>
                  {u.lessons.map((l) => (
                    <li key={l.id}>
                      <button type="button" className={`cp__lesson${current === l.id ? " is-current" : ""}${done(l.id) ? " is-done" : ""}`} aria-current={current === l.id ? "page" : undefined} onClick={() => select(l.id)}>
                        <span className="cp__check" aria-hidden="true">
                          {done(l.id) ? "✓" : LESSON_KIND_ICON[l.kind]}
                        </span>
                        <span className="cp__lessontitle">{l.title}</span>
                        <span className="ln-muted cp__min">{l.minutes}′</span>
                        <span className="sr-only">{done(l.id) ? "(done)" : ""}</span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      className={`cp__lesson cp__lesson--quiz${current === unitQuizKey(u.id) ? " is-current" : ""}${done(unitQuizKey(u.id)) ? " is-done" : ""}`}
                      onClick={() => select(unitQuizKey(u.id))}
                    >
                      <span className="cp__check" aria-hidden="true">
                        {done(unitQuizKey(u.id)) ? "✓" : "★"}
                      </span>
                      <span className="cp__lessontitle">End-of-unit quiz</span>
                    </button>
                  </li>
                </ol>
              </section>
            );
          })}
        </nav>

        <main className="cp__main">
          {item && (
            <LessonPane
              key={item.key}
              course={course}
              item={item}
              state={course.lessons_[item.key]}
              onReload={onReload}
            />
          )}
          {showRating && <RatingPrompt courseId={course.id} unitTitle={item.unit.title} onDone={onReload} />}
          <div className="cp__pager">
            <button type="button" className="ln-btn ln-btn--ghost" disabled={index <= 0} onClick={() => select(items[index - 1].key)}>
              ← Previous
            </button>
            <button type="button" className="ln-btn ln-btn--secondary" disabled={index >= items.length - 1} onClick={() => select(items[index + 1].key)}>
              Next →
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}

function LessonPane({
  course,
  item,
  state,
  onReload,
}: {
  course: CourseView;
  item: Item;
  state: LessonState | undefined;
  onReload: () => Promise<void>;
}) {
  const [opening, setOpening] = useState(false);
  const [toggling, setToggling] = useState(false);
  const { lesson, unit } = item;
  const ready = state?.status === "ready";
  const isDone = Boolean(state?.completedAt);
  const kind = lesson?.kind ?? "quiz";

  const open = async () => {
    setOpening(true);
    const r = await api(`/api/courses/${course.id}/lessons/${encodeURIComponent(item.key)}`, { body: {} });
    setOpening(false);
    if (!r.ok) return toast(r.error, "error");
    await onReload();
  };
  const toggle = async () => {
    setToggling(true);
    const r = await api(`/api/courses/${course.id}/lessons/${encodeURIComponent(item.key)}`, { method: "PATCH", body: { done: !isDone } });
    setToggling(false);
    if (!r.ok) return toast(r.error, "error");
    await onReload();
  };
  const fileLinks = Object.fromEntries(course.files.map((f) => [f.name, f.id]));

  const doneButton = (
    <button type="button" className={`ln-btn ${isDone ? "ln-btn--ghost" : "ln-btn--secondary"}`} disabled={toggling} onClick={() => void toggle()}>
      {isDone ? "✓ Done · undo" : "Mark as done"}
    </button>
  );

  return (
    <article className="ln-card cp__pane">
      <span className="ln-label">
        Unit {item.unitIndex + 1} · {unit.title}
      </span>
      <h2 className="cp__lessonh">{lesson ? lesson.title : `${unit.title}: end-of-unit quiz`}</h2>
      <div className="ln-row cp__badges">
        <span className="ln-badge ln-badge--accent">
          {LESSON_KIND_ICON[kind]} {lesson ? LESSON_KIND_LABEL[lesson.kind] : "End-of-unit quiz"}
        </span>
        {lesson && <span className="ln-badge ln-badge--neutral">{lesson.minutes} min</span>}
        {isDone && <span className="ln-badge ln-badge--success">Done</span>}
      </div>
      {lesson?.objectives.length ? (
        <div className="cp__objectives">
          <b>You&apos;ll be able to</b>
          <ul>
            {lesson.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      ) : !lesson ? (
        <p className="ln-muted">A quiz across every lesson in this unit: {unit.lessons.map((l) => l.title).join(", ")}.</p>
      ) : null}
      {lesson && lesson.sources.length > 0 && (
        <div className="cp__sources">
          <b>Sources</b>
          {lesson.sources.map((s, i) =>
            s.fileId ? (
              <Link key={i} className="ln-chip ln-chip--muted" href={`/files/${s.fileId}${s.pages?.[0] ? `?page=${s.pages[0]}` : ""}`}>
                {course.files.find((f) => f.id === s.fileId)?.name ?? "Your file"}
                {s.pages?.length ? ` · p.${s.pages[0]}${s.pages.length > 1 ? `–${s.pages[s.pages.length - 1]}` : ""}` : ""}
              </Link>
            ) : /^https?:\/\//.test(s.web ?? "") ? (
              <a key={i} className="ln-chip ln-chip--muted" href={s.web} target="_blank" rel="noreferrer noopener">
                {s.web}
              </a>
            ) : (
              <span key={i} className="ln-chip ln-chip--muted">
                {s.web}
              </span>
            ),
          )}
        </div>
      )}

      <div className="cp__action">
        {!ready ? (
          <div className="cp__start">
            {state?.status === "failed" && <p className="ln-banner ln-banner--warn">The last attempt to prepare this lesson failed. Try again.</p>}
            <button type="button" className="ln-btn ln-btn--primary" disabled={opening} onClick={() => void open()}>
              {opening ? (
                <>
                  <span className="ln-spin" /> Preparing your lesson…
                </>
              ) : state?.status === "failed" ? (
                "Try again"
              ) : kind === "quiz" ? (
                "Build the quiz"
              ) : (
                "Start lesson"
              )}
            </button>
            {opening && (
              <span className="ln-muted">
                {kind === "whiteboard" || kind === "pdf" ? "Setting up your tutor session." : kind === "quiz" ? "Writing questions." : "Writing it for you, about half a minute."}
              </span>
            )}
            {isDone && doneButton}
          </div>
        ) : state.sessionId ? (
          <div className="cp__start">
            <Link className="ln-btn ln-btn--primary" href={kind === "pdf" ? `/pdf-session/${state.sessionId}` : `/whiteboard/${state.sessionId}`}>
              ▶ {isDone ? "Revisit lesson" : "Enter lesson"}
            </Link>
            {doneButton}
            <span className="ln-muted">Your tutor teaches it out loud. Leaving the session brings you back here.</span>
          </div>
        ) : state.materialId ? (
          <div className="cp__start">
            <Link className="ln-btn ln-btn--primary" href={`/quiz/${state.materialId}`}>
              {isDone ? "Review or retake the quiz" : "Start the quiz"}
            </Link>
            <span className="ln-muted">It counts as done once you submit it.</span>
          </div>
        ) : (
          <>
            <div className="cp__reading">
              <Markdown text={state.markdown ?? ""} fileLinks={fileLinks} />
            </div>
            <div className="cp__start">{doneButton}</div>
          </>
        )}
      </div>
    </article>
  );
}

/** Spec 11 ratings: after finishing a unit of a marketplace course, 5 stars + an optional line. */
function RatingPrompt({ courseId, unitTitle, onDone }: { courseId: string; unitTitle: string; onDone: () => Promise<void> }) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [review, setReview] = useState("");
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const send = async () => {
    if (!stars) return;
    setBusy(true);
    const r = await api(`/api/courses/${courseId}/rating`, { body: { stars, review: review.trim() || null } });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast("Thanks for rating this course.");
    await onDone();
  };
  return (
    <section className="ln-card cp__rate" aria-label="Rate this course">
      <b>You finished “{unitTitle}”. Rate this course?</b>
      <div className="cp__stars" role="radiogroup" aria-label="Stars" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} className={(hover || stars) >= n ? "is-on" : ""} onMouseEnter={() => setHover(n)} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <input className="ln-input" maxLength={200} placeholder="Optional: one line for other learners" value={review} onChange={(e) => setReview(e.target.value)} />
      <div className="ln-row" style={{ gap: 8 }}>
        <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={!stars || busy} onClick={() => void send()}>
          Submit rating
        </button>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setHidden(true)}>
          Not now
        </button>
      </div>
    </section>
  );
}
