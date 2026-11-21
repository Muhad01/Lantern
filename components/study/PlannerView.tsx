"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { createActivity } from "@/lib/client/activities";
import { download, localToday, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import { PLAN_ACTIVITY_LABEL, type PlanItem } from "@/lib/shared/study";
import StudyHeader, { StudyState } from "./StudyHeader";

const DAY = 86_400_000;
const parse = (d: string) => new Date(`${d}T12:00:00`);
const iso = (d: Date) => localToday(d);
const addDays = (d: string, n: number) => iso(new Date(parse(d).getTime() + n * DAY));
const nice = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  parse(d).toLocaleDateString(undefined, opts);
const weekStart = (d: string) => addDays(d, -((parse(d).getDay() + 6) % 7)); // Monday

/** `/planner/[id]` (spec 10 §4): the plan as a list or a week calendar, with check-off and .ics export. */
export default function PlannerView({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, setData } = useMaterial(id, "plan");
  const [view, setView] = useState<"list" | "week">("list");
  const [week, setWeek] = useState(() => weekStart(localToday()));
  const [starting, setStarting] = useState<string | null>(null);
  const today = localToday();

  useEffect(() => {
    if (data?.moved) toast(`Moved ${data.moved} missed task${data.moved === 1 ? "" : "s"} to upcoming days.`, "info", 4000);
  }, [data?.moved]);

  if (!data) return <StudyState error={error} />;
  const { items, settings } = data;
  const doneCount = items.filter((i) => i.status === "done").length;
  const exams = new Map(settings.exams.map((e) => [e.date, e.name]));

  const toggle = async (it: PlanItem) => {
    const status = it.status === "done" ? "todo" : "done";
    setData({ ...data, items: items.map((x) => (x.id === it.id ? { ...x, status } : x)) });
    const r = await api(`/api/materials/${id}/items/${it.id}`, { method: "PATCH", body: { status } });
    if (!r.ok) toast(r.error, "error");
  };

  const start = async (it: PlanItem) => {
    if (it.activity === "reading" && data.summary.sourceFiles[0]) {
      const page = /pages?\s+(\d+)/i.exec(it.details)?.[1];
      router.push(`/files/${data.summary.sourceFiles[0].id}${page ? `?page=${page}` : ""}`);
      return;
    }
    setStarting(it.id);
    const tool = it.activity === "whiteboard" ? "whiteboard" : it.activity === "flashcards" ? "flashcards" : it.activity === "quiz" ? "quiz" : null;
    const prompt =
      it.activity === "whiteboard"
        ? `Teach me ${it.topic}. ${it.details}`
        : it.activity === "flashcards"
          ? `Make flashcards on ${it.topic}. ${it.details}`
          : it.activity === "quiz"
            ? `Quiz me on ${it.topic}. ${it.details}`
            : `Help me ${it.activity === "practice" ? "practise" : "review"} ${it.topic}. ${it.details}`;
    const r = await createActivity({ prompt, tool, fileIds: data.summary.sourceFiles.map((f) => f.id) });
    setStarting(null);
    if (!r.ok) return toast(r.error, "error");
    void api(`/api/materials/${id}/items/${it.id}`, { method: "PATCH", body: { linkedSessionId: r.data.activity.id } });
    router.push(r.data.activity.type === "whiteboard" ? `/whiteboard/${r.data.activity.id}` : `/c/${r.data.activity.id}`);
  };

  const byDate = new Map<string, PlanItem[]>();
  for (const it of items) byDate.set(it.date, [...(byDate.get(it.date) ?? []), it]);
  const dates = [...new Set([...byDate.keys(), ...exams.keys()])].sort();

  const itemRow = (it: PlanItem, compact = false) => (
    <div key={it.id} className={`pl-item${it.status === "done" ? " is-done" : ""}${compact ? " pl-item--compact" : ""}`}>
      <button
        type="button"
        className="pl-check"
        role="checkbox"
        aria-checked={it.status === "done"}
        aria-label={`Mark "${it.topic}" ${it.status === "done" ? "not done" : "done"}`}
        onClick={() => void toggle(it)}
      >
        {it.status === "done" ? "✓" : ""}
      </button>
      <div className="pl-item__body">
        <b className="pl-item__topic">{it.topic}</b>
        <span className="pl-item__meta">
          <span className={`pl-act pl-act--${it.activity}`}>{PLAN_ACTIVITY_LABEL[it.activity]}</span> · {it.minutes} min
          {it.rescheduledFrom && <span className="ln-badge ln-badge--accent pl-moved">Moved from {nice(it.rescheduledFrom, { month: "short", day: "numeric" })}</span>}
        </span>
        {!compact && it.details && <span className="ln-muted pl-item__details">{it.details}</span>}
      </div>
      {it.status !== "done" &&
        (it.linkedSessionId ? (
          <Link className="ln-btn ln-btn--ghost ln-btn--sm" href={it.activity === "whiteboard" ? `/whiteboard/${it.linkedSessionId}` : `/c/${it.linkedSessionId}`}>
            Continue
          </Link>
        ) : (
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={starting === it.id} onClick={() => void start(it)}>
            {starting === it.id ? "Starting…" : "Start"}
          </button>
        ))}
    </div>
  );

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  return (
    <div className="page st-page pl">
      <StudyHeader summary={data.summary}>
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=ics`)}>
          Add to calendar (.ics)
        </button>
      </StudyHeader>

      <div className="pl-top">
        <div className="pl-progress">
          <span>
            <b>{doneCount}</b> of {items.length} done
          </span>
          <div className="ln-progress" style={{ width: 200 }}>
            <i style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="pl-exams">
          {settings.exams.map((e) => {
            const days = Math.round((parse(e.date).getTime() - parse(today).getTime()) / DAY);
            return (
              <span key={e.date + e.name} className="ln-chip ln-chip--muted">
                📝 {e.name} · {nice(e.date, { month: "short", day: "numeric" })}
                {days >= 0 ? ` · ${days === 0 ? "today" : `in ${days} d`}` : ""}
              </span>
            );
          })}
        </div>
        <div className="ln-seg ln-seg--sm" role="radiogroup" aria-label="View">
          <button type="button" role="radio" aria-checked={view === "list"} onClick={() => setView("list")}>
            List
          </button>
          <button type="button" role="radio" aria-checked={view === "week"} onClick={() => setView("week")}>
            Week
          </button>
        </div>
      </div>

      {view === "list" ? (
        <div className="pl-list">
          {dates.map((d) => {
            const its = byDate.get(d) ?? [];
            const mins = its.reduce((s, i) => s + i.minutes, 0);
            return (
              <section key={d} className={`pl-day${d === today ? " is-today" : ""}${d < today ? " is-past" : ""}`}>
                <header className="pl-day__head">
                  <b>{d === today ? "Today" : nice(d)}</b>
                  {its.length > 0 && <span className="ln-muted">{Math.round((mins / 60) * 10) / 10} h</span>}
                  {exams.has(d) && <span className="ln-badge ln-badge--danger">📝 {exams.get(d)}</span>}
                  {settings.restDays.includes(parse(d).getDay()) && !its.length && <span className="ln-muted">Rest day</span>}
                </header>
                {its.map((it) => itemRow(it))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="pl-week">
          <div className="pl-week__nav">
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setWeek(addDays(week, -7))}>
              ← Previous
            </button>
            <b>
              {nice(week, { month: "short", day: "numeric" })} – {nice(addDays(week, 6), { month: "short", day: "numeric" })}
            </b>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setWeek(weekStart(today))}>
              This week
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setWeek(addDays(week, 7))}>
              Next →
            </button>
          </div>
          <div className="pl-week__grid">
            {weekDays.map((d) => {
              const its = byDate.get(d) ?? [];
              const rest = settings.restDays.includes(parse(d).getDay());
              return (
                <div key={d} className={`pl-col${d === today ? " is-today" : ""}${rest ? " is-rest" : ""}`}>
                  <div className="pl-col__head">
                    <span className="ln-muted">{nice(d, { weekday: "short" })}</span>
                    <b>{parse(d).getDate()}</b>
                  </div>
                  {exams.has(d) && <div className="pl-col__exam">📝 {exams.get(d)}</div>}
                  {its.map((it) => itemRow(it, true))}
                  {!its.length && <span className="ln-muted pl-col__empty">{rest ? "Rest" : "—"}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="ln-muted pl-foot">
        Missed tasks move to the next days with free study time (up to the day before your last exam). Import the .ics into
        Google Calendar, Apple Calendar or Outlook.
      </p>
    </div>
  );
}
