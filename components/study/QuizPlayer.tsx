"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { createActivity } from "@/lib/client/activities";
import { download, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import {
  QUESTION_TYPE_LABEL,
  type PublicQuestion,
  type QuestionResult,
  type QuizAnswer,
  type QuizAttempt,
  type QuizQuestion,
} from "@/lib/shared/study";
import { Inline } from "./Inline";
import StudyHeader, { Cite, StudyState } from "./StudyHeader";

type Review = { attempt: QuizAttempt; questions: QuizQuestion[] };
type Phase = "intro" | "running" | "grading" | "review";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
const answered = (a: QuizAnswer | undefined) =>
  !(a === undefined || a === null || (typeof a === "string" && !a.trim()) || (Array.isArray(a) && !a.length));

/**
 * `/quiz/[id]` (spec 10 §3, §10): take a quiz, untimed or timed (per quiz or per question;
 * warning at 1 minute, auto-submit at 0), then a review with partial credit, the rubric for
 * short answers, explanations with source pages, and weak topics to review.
 */
export default function QuizPlayer({ id }: { id: string }) {
  const { data, error, reload } = useMaterial(id, "quiz");
  const [phase, setPhase] = useState<Phase>("intro");
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const warned = useRef(false);
  const submitting = useRef(false);

  const settings = data?.settings;
  const questions = data?.questions ?? [];

  const submit = useCallback(
    async (timedOut = false) => {
      if (submitting.current) return;
      submitting.current = true;
      setPhase("grading");
      const r = await api<Review>(`/api/materials/${id}/attempts`, { body: { answers, timedOut } });
      submitting.current = false;
      if (!r.ok) {
        toast(r.error, "error");
        setPhase("running");
        return;
      }
      setReview(r.data);
      setPhase("review");
      void reload();
    },
    [answers, id, reload],
  );

  // Timer: per quiz counts down once; per question resets on each question.
  useEffect(() => {
    if (phase !== "running" || left === null) return;
    if (left <= 0) {
      if (settings?.timer === "question" && index < questions.length - 1) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setIndex((i) => i + 1);
        setLeft(settings.seconds);
        warned.current = false;
      } else {
        toast("Time's up. Submitting your answers.", "info");
        void submit(true);
      }
      return;
    }
    if (left <= 60 && !warned.current && (settings?.timer === "quiz" || (settings?.seconds ?? 0) > 60)) {
      warned.current = true;
      toast("1 minute left.", "info");
    }
    const t = setTimeout(() => setLeft((s) => (s === null ? s : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [phase, left, settings, index, questions.length, submit]);

  if (!data || !settings) return <StudyState error={error} />;

  const start = () => {
    setAnswers({});
    setIndex(0);
    setReview(null);
    warned.current = false;
    setLeft(settings.timer === "off" ? null : settings.seconds);
    setPhase("running");
  };
  const openAttempt = async (attemptId: string) => {
    const r = await api<Review>(`/api/materials/${id}/attempts/${attemptId}`);
    if (!r.ok) return toast(r.error, "error");
    setReview(r.data);
    setPhase("review");
  };
  const goTo = (i: number) => {
    if (settings.timer === "question") return; // per-question timing moves forward only
    setIndex(Math.max(0, Math.min(questions.length - 1, i)));
  };
  const next = () => {
    if (index === questions.length - 1) return void submit();
    setIndex(index + 1);
    if (settings.timer === "question") {
      setLeft(settings.seconds);
      warned.current = false;
    }
  };

  const q = questions[index];
  const nAnswered = questions.filter((x) => answered(answers[x.id])).length;

  return (
    <div className="page st-page quiz">
      <StudyHeader summary={data.summary}>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=md`)}>
          Export
        </button>
      </StudyHeader>

      {phase === "intro" && (
        <section className="ln-card quiz__intro">
          <h2 className="h-sec">Ready?</h2>
          <ul className="quiz__facts">
            <li>
              <b>{questions.length}</b> questions · {questions.reduce((s, x) => s + x.points, 0)} points
            </li>
            <li>{[...new Set(questions.map((x) => QUESTION_TYPE_LABEL[x.type]))].join(" · ")}</li>
            <li>Difficulty: {settings.difficulty}</li>
            <li>
              {settings.timer === "off"
                ? "Untimed"
                : settings.timer === "quiz"
                  ? `Timed: ${fmt(settings.seconds)} for the whole quiz (auto-submits at 0)`
                  : `Timed: ${fmt(settings.seconds)} per question (moves on at 0)`}
            </li>
          </ul>
          <button type="button" className="ln-btn ln-btn--primary" onClick={start}>
            {data.attempts.length ? "Take it again" : "Start the quiz"}
          </button>
          {data.attempts.length > 0 && (
            <div className="quiz__history">
              <span className="ln-label">Past attempts</span>
              {data.attempts.map((a) => (
                <button key={a.id} type="button" className="quiz__past" onClick={() => void openAttempt(a.id)}>
                  <b>{pct(a.score, a.maxScore)}%</b>
                  <span className="ln-muted">
                    {a.score}/{a.maxScore} · {new Date(a.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </span>
                  {a.weakTopics.length > 0 && <span className="ln-muted quiz__weakline">Weak: {a.weakTopics.join(", ")}</span>}
                  <span className="ln-link">Review →</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {phase === "running" && q && (
        <section className="quiz__run">
          <div className="quiz__status">
            <span className="ln-muted">
              Question {index + 1} of {questions.length} · {nAnswered} answered
            </span>
            {left !== null && (
              <span className={`quiz__timer${left <= 60 ? " is-warn" : ""}`} role="timer" aria-live={left <= 60 ? "polite" : "off"}>
                ⏱ {fmt(left)}
              </span>
            )}
          </div>
          <div className="ln-progress">
            <i style={{ width: `${((index + 1) / questions.length) * 100}%` }} />
          </div>
          <article className="ln-card quiz__q">
            <span className="ln-label">
              {QUESTION_TYPE_LABEL[q.type]} · {q.points} pt{q.points === 1 ? "" : "s"}
            </span>
            <h2 className="quiz__prompt">
              <Inline text={q.prompt} />
            </h2>
            <AnswerInput q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          </article>
          <div className="quiz__nav">
            <button type="button" className="ln-btn ln-btn--ghost" disabled={index === 0 || settings.timer === "question"} onClick={() => goTo(index - 1)}>
              ← Back
            </button>
            {settings.timer !== "question" && (
              <div className="quiz__dots" role="tablist" aria-label="Questions">
                {questions.map((x, i) => (
                  <button
                    key={x.id}
                    type="button"
                    role="tab"
                    aria-selected={i === index}
                    aria-label={`Question ${i + 1}${answered(answers[x.id]) ? " (answered)" : ""}`}
                    className={`quiz__dot${answered(answers[x.id]) ? " is-done" : ""}`}
                    onClick={() => goTo(i)}
                  />
                ))}
              </div>
            )}
            <button type="button" className="ln-btn ln-btn--primary" onClick={next}>
              {index === questions.length - 1 ? "Submit" : "Next →"}
            </button>
          </div>
          {index < questions.length - 1 && settings.timer !== "question" && (
            <button type="button" className="ln-link quiz__submitnow" onClick={() => void submit()}>
              Submit now ({nAnswered}/{questions.length} answered)
            </button>
          )}
        </section>
      )}

      {phase === "grading" && (
        <section className="ln-card quiz__grading" role="status">
          <span className="ln-spin" />
          <b>Grading…</b>
          <span className="ln-muted">
            {questions.some((x) => x.type === "short") ? "Lumi is reading your short answers against the rubric." : "Checking your answers."}
          </span>
        </section>
      )}

      {phase === "review" && review && <ReviewView review={review} sourceFileIds={data.summary.sourceFiles.map((f) => f.id)} onRetake={start} onBack={() => setPhase("intro")} />}
    </div>
  );
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function AnswerInput({ q, value, onChange }: { q: PublicQuestion; value: QuizAnswer | undefined; onChange: (v: QuizAnswer) => void }) {
  switch (q.type) {
    case "mcq":
      return (
        <div className="quiz__opts" role="radiogroup" aria-label="Options">
          {q.options?.map((o, i) => (
            <button key={i} type="button" role="radio" aria-checked={value === i} className="quiz__opt" onClick={() => onChange(i)}>
              <span className="quiz__letter">{String.fromCharCode(65 + i)}</span>
              <span>
                <Inline text={o} />
              </span>
            </button>
          ))}
        </div>
      );
    case "multi": {
      const set = new Set(Array.isArray(value) ? value : []);
      return (
        <div className="quiz__opts" role="group" aria-label="Select all that apply">
          <span className="ln-muted quiz__hint">Select all that apply</span>
          {q.options?.map((o, i) => (
            <button
              key={i}
              type="button"
              role="checkbox"
              aria-checked={set.has(i)}
              className="quiz__opt quiz__opt--multi"
              onClick={() => {
                const n = new Set(set);
                if (n.has(i)) n.delete(i);
                else n.add(i);
                onChange([...n].sort((a, b) => a - b));
              }}
            >
              <span className="quiz__box" aria-hidden="true">
                {set.has(i) ? "✓" : ""}
              </span>
              <span>
                <Inline text={o} />
              </span>
            </button>
          ))}
        </div>
      );
    }
    case "tf":
      return (
        <div className="quiz__opts quiz__opts--tf" role="radiogroup" aria-label="True or false">
          {[true, false].map((b) => (
            <button key={String(b)} type="button" role="radio" aria-checked={value === b} className="quiz__opt" onClick={() => onChange(b)}>
              {b ? "True" : "False"}
            </button>
          ))}
        </div>
      );
    case "numeric":
      return (
        <label className="quiz__num">
          <span className="sr-only">Your answer</span>
          <input
            className="ln-input"
            inputMode="decimal"
            placeholder="Your answer"
            value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
            onChange={(e) => onChange(e.target.value.replace(/[^\d.,eE+-]/g, ""))}
          />
          {q.unit && <span className="ln-muted">{q.unit}</span>}
        </label>
      );
    default:
      return (
        <label className="quiz__short">
          <span className="sr-only">Your answer</span>
          <textarea
            className="ln-input"
            rows={4}
            maxLength={4000}
            placeholder="Write your answer in a few sentences"
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      );
  }
}

function correctText(q: QuizQuestion): string {
  switch (q.type) {
    case "mcq":
      return `${String.fromCharCode(65 + (q.answer as number))}. ${q.options?.[q.answer as number] ?? ""}`;
    case "multi":
      return (q.answer as number[]).map((i) => `${String.fromCharCode(65 + i)}. ${q.options?.[i] ?? ""}`).join("; ");
    case "tf":
      return q.answer ? "True" : "False";
    case "numeric":
      return `${q.answer}${q.unit ? ` ${q.unit}` : ""}${q.tolerance ? ` (±${q.tolerance})` : ""}`;
    default:
      return String(q.answer);
  }
}

function yourText(q: QuizQuestion, a: QuizAnswer | undefined): string {
  if (!answered(a)) return "—";
  switch (q.type) {
    case "mcq":
      return `${String.fromCharCode(65 + Number(a))}. ${q.options?.[Number(a)] ?? ""}`;
    case "multi":
      return (a as number[]).map((i) => `${String.fromCharCode(65 + i)}. ${q.options?.[i] ?? ""}`).join("; ");
    case "tf":
      return a ? "True" : "False";
    default:
      return String(a);
  }
}

function ReviewView({ review, sourceFileIds, onRetake, onBack }: { review: Review; sourceFileIds: string[]; onRetake: () => void; onBack: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const { attempt, questions } = review;
  const byId = new Map<string, QuestionResult>(attempt.results.map((r) => [r.questionId, r]));
  const score = pct(attempt.score, attempt.maxScore);

  const reviewTopic = async (topic: string) => {
    setBusy(topic);
    const r = await createActivity({
      prompt: `Teach me "${topic}". I got it wrong in a quiz, so focus on what people usually misunderstand.`,
      tool: "whiteboard",
      fileIds: sourceFileIds,
    });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    router.push(`/whiteboard/${r.data.activity.id}`);
  };

  return (
    <section className="quiz__review">
      <div className="ln-card quiz__score">
        <div className={`quiz__ring${score >= 80 ? " is-good" : score >= 50 ? " is-ok" : " is-low"}`} style={{ ["--p" as string]: score }}>
          <b>{score}%</b>
        </div>
        <div className="quiz__scoretext">
          <h2 className="h-sec">
            {attempt.score} / {attempt.maxScore} points
          </h2>
          <span className="ln-muted">
            {attempt.timedOut ? "Submitted when the time ran out. " : ""}
            {new Date(attempt.createdAt).toLocaleString()}
          </span>
          <div className="ln-row" style={{ gap: 8, marginTop: 8 }}>
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={onRetake}>
              Retake
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={onBack}>
              All attempts
            </button>
          </div>
        </div>
      </div>

      {attempt.weakTopics.length > 0 && (
        <div className="ln-card quiz__weak">
          <span className="ln-label">Weak topics</span>
          <p className="ln-muted" style={{ margin: 0 }}>
            Added to your Weak spots in the Learning Feed. A short lesson usually fixes these fastest.
          </p>
          <div className="quiz__weaklist">
            {attempt.weakTopics.map((t) => (
              <div key={t} className="quiz__weakrow">
                <b>{t}</b>
                <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={busy === t} onClick={() => void reviewTopic(t)}>
                  {busy === t ? "Opening…" : `Review session on ${t}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <ol className="quiz__results">
        {questions.map((q, i) => {
          const r = byId.get(q.id);
          const verdict = r?.verdict ?? "unanswered";
          return (
            <li key={q.id} className={`ln-card quiz__result is-${verdict}`}>
              <div className="quiz__resulthead">
                <span className="ln-label">
                  {i + 1}. {QUESTION_TYPE_LABEL[q.type]} · {q.topic}
                </span>
                <span className={`quiz__verdict is-${verdict}`}>
                  {verdict === "correct" ? "✓ Correct" : verdict === "partial" ? "◐ Partial" : verdict === "wrong" ? "✗ Wrong" : "– Unanswered"} · {r?.earned ?? 0}/{q.points}
                </span>
              </div>
              <p className="quiz__prompt quiz__prompt--sm">
                <Inline text={q.prompt} />
              </p>
              <dl className="quiz__answers">
                <dt>Your answer</dt>
                <dd>
                  <Inline text={yourText(q, attempt.answers[q.id])} />
                </dd>
                {verdict !== "correct" && (
                  <>
                    <dt>{q.type === "short" ? "Model answer" : "Correct answer"}</dt>
                    <dd>
                      <Inline text={correctText(q)} />
                    </dd>
                  </>
                )}
              </dl>
              {r?.rubric && (
                <ul className="quiz__rubric" aria-label="Rubric">
                  {r.rubric.map((p, j) => (
                    <li key={j} className={p.met ? "is-met" : ""}>
                      <span aria-hidden="true">{p.met ? "✓" : "○"}</span> {p.point}
                    </li>
                  ))}
                </ul>
              )}
              {r?.feedback && verdict !== "unanswered" && q.type === "short" && <p className="quiz__feedback">{r.feedback}</p>}
              {r?.feedback && q.type === "multi" && verdict !== "correct" && <p className="quiz__feedback">{r.feedback}</p>}
              {q.explanation && (
                <p className="quiz__expl">
                  <b>Why: </b>
                  <Inline text={q.explanation} />
                  {q.citation && (
                    <>
                      {" "}
                      <span className="ln-muted">({q.citation.fileName}</span> <Cite {...q.citation} />
                      <span className="ln-muted">)</span>
                    </>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
