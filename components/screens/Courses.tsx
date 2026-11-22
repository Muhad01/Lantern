"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import CourseCover from "@/components/courses/CourseCover";
import CourseMenu from "@/components/courses/CourseMenu";
import { api } from "@/lib/client/api";
import { localToday } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import { LEVEL_LABEL, type Cover, type CourseSummary, type TemplateCard } from "@/lib/shared/courses";

type Tab = "all" | "progress" | "completed" | "archived";
type Overview = {
  week: { start: string; days: { date: string; minutes: number; sessions: number }[]; sessions: number; minutes: number };
  resume: {
    courseId: string;
    courseTitle: string;
    cover: Cover;
    unitTitle: string;
    lessonId: string;
    lessonTitle: string;
    kind: string;
    minutes: number;
    progress: number;
  } | null;
};

const DAY = 86_400_000;
const parse = (d: string) => new Date(`${d}T12:00:00`);
const addDays = (d: string, n: number) => localToday(new Date(parse(d).getTime() + n * DAY));
const monday = (d: string) => addDays(d, -((parse(d).getDay() + 6) % 7));

/** `/courses` (spec 11 Your Courses). */
export default function CoursesScreen() {
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    const r = await api<{ courses: CourseSummary[] }>("/api/courses");
    if (r.ok) setCourses(r.data.courses);
    else toast(r.error, "error");
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  // Keep "Generating…" cards fresh.
  const generating = courses?.some((c) => c.status === "generating");
  useEffect(() => {
    if (!generating) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [generating, load]);

  const list = (courses ?? []).filter((c) => {
    if (tab === "archived" ? c.status !== "archived" : c.status === "archived") return false;
    if (tab === "progress" && (c.completedAt || c.status !== "active")) return false;
    if (tab === "completed" && !c.completedAt) return false;
    const s = q.trim().toLowerCase();
    return !s || c.title.toLowerCase().includes(s) || c.description.toLowerCase().includes(s);
  });
  const archived = courses?.filter((c) => c.status === "archived").length ?? 0;
  const shelfEmpty = courses !== null && !courses.some((c) => c.status !== "archived");

  return (
    <div className="page crs">
      <div className="crs__main">
        <header className="crs__head">
          <h1 className="h-title">Your Courses</h1>
          <label className="search crs__search">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Search your courses</span>
            <input placeholder="Search your courses" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </header>
        <nav className="mat-tabs" role="tablist" aria-label="Filter courses">
          {(
            [
              ["all", "All"],
              ["progress", "In Progress"],
              ["completed", "Completed"],
              ...(archived ? ([["archived", `Archived`]] as const) : []),
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              {label}
              {id === "archived" && <span className="mat-tabs__n">{archived}</span>}
            </button>
          ))}
        </nav>

        {!courses ? (
          <div className="crs__grid" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ln-skel" style={{ height: 250, borderRadius: 14 }} />
            ))}
          </div>
        ) : shelfEmpty && tab !== "archived" ? (
          <div className="ln-empty crs__empty">
            <svg viewBox="0 0 160 100" width="160" aria-hidden="true" className="crs__shelf">
              <path d="M10 82h140" />
              <rect x="28" y="40" width="16" height="42" rx="3" />
              <rect x="48" y="30" width="14" height="52" rx="3" />
              <rect x="66" y="48" width="18" height="34" rx="3" className="dashed" />
              <rect x="90" y="36" width="16" height="46" rx="3" className="dashed" />
              <circle cx="128" cy="62" r="12" />
            </svg>
            <h4>Your shelf is empty.</h4>
            <p>Build your first course or grab one from the marketplace.</p>
            <div className="ln-row" style={{ gap: 8, justifyContent: "center" }}>
              <Link className="ln-btn ln-btn--primary" href="/home?mode=craft">
                Build a course
              </Link>
              <Link className="ln-btn ln-btn--secondary" href="/marketplace">
                Browse the marketplace
              </Link>
            </div>
          </div>
        ) : !list.length ? (
          <p className="ln-muted crs__none">No courses match.</p>
        ) : (
          <div className="crs__grid">
            {list.map((c) => (
              <CourseCard key={c.id} c={c} onChanged={load} />
            ))}
          </div>
        )}
      </div>

      <aside className="crs__side">
        <WeekCard />
        <PickUp />
        <MarketPreview />
      </aside>
    </div>
  );
}

function CourseCard({ c, onChanged }: { c: CourseSummary; onChanged: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(c.title);
  const save = async () => {
    setRenaming(false);
    const t = title.trim();
    if (!t || t === c.title) return setTitle(c.title);
    const r = await api(`/api/courses/${c.id}`, { method: "PATCH", body: { title: t } });
    if (!r.ok) {
      setTitle(c.title);
      return toast(r.error, "error");
    }
    onChanged();
  };
  const badge =
    c.status === "generating"
      ? { cls: "ln-badge--accent", text: "Building syllabus…" }
      : c.status === "draft"
        ? { cls: "ln-badge--accent", text: "Syllabus ready to review" }
        : c.status === "failed"
          ? { cls: "ln-badge--danger", text: "Needs a retry" }
          : c.completedAt
            ? { cls: "ln-badge--success", text: "Completed" }
            : c.status === "archived"
              ? { cls: "ln-badge--neutral", text: "Archived" }
              : null;
  return (
    <article className="ln-course crs-card">
      <Link className="crs-card__link" href={`/courses/${c.id}`} aria-label={`Open ${c.title}`} />
      <CourseCover cover={c.cover} />
      <div className="ln-course__body">
        <div className="crs-card__top">
          <span className="ln-badge ln-badge--neutral">{LEVEL_LABEL[c.level]}</span>
          {c.source === "marketplace" && <span className="ln-badge ln-badge--neutral">Marketplace</span>}
          <span className="crs-card__menu">
            <CourseMenu course={c} onChanged={onChanged} onDeleted={onChanged} onRename={() => setRenaming(true)} />
          </span>
        </div>
        {renaming ? (
          <input
            className="ln-input crs-card__rename"
            autoFocus
            value={title}
            maxLength={120}
            aria-label="Course name"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void save()}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") {
                setTitle(c.title);
                setRenaming(false);
              }
            }}
          />
        ) : (
          <h3 className="ln-course__title" style={{ margin: 0 }}>
            {title}
          </h3>
        )}
        {badge && <span className={`ln-badge ${badge.cls}`} style={{ alignSelf: "flex-start" }}>{badge.text}</span>}
        {(c.status === "active" || c.status === "archived") && (
          <div className="crs-card__progress">
            <div className="ln-progress">
              <i style={{ width: `${c.progress}%` }} />
            </div>
            <span>{c.progress}%</span>
          </div>
        )}
      </div>
      <div className="ln-course__foot">
        <span className="ln-muted" style={{ fontSize: 12 }}>
          {c.lessons ? `${c.completed}/${c.lessons} lessons` : ""}
        </span>
        <span className="ln-muted" style={{ fontSize: 12 }}>
          {c.lastOpenedAt ? `Opened ${relative(c.lastOpenedAt)}` : ""}
        </span>
      </div>
    </article>
  );
}

function relative(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? `${days} days ago` : new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function WeekCard() {
  const [week, setWeek] = useState(() => monday(localToday()));
  const [data, setData] = useState<Overview["week"] | null>(null);
  useEffect(() => {
    let alive = true;
    void api<Overview>(`/api/courses/overview?week=${week}`).then((r) => alive && r.ok && setData(r.data.week));
    return () => {
      alive = false;
    };
  }, [week]);
  const thisWeek = monday(localToday());
  const today = localToday();
  return (
    <section className="rail-card crs-week" aria-label="This week">
      <div className="crs-week__head">
        <b>{week === thisWeek ? "This week" : `Week of ${parse(week).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}</b>
        <span className="crs-week__nav">
          <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}>
            ‹
          </button>
          <button type="button" className="ln-iconbtn ln-iconbtn--sm" aria-label="Next week" disabled={week >= thisWeek} onClick={() => setWeek(addDays(week, 7))}>
            ›
          </button>
        </span>
      </div>
      <p className="crs-week__count">
        <b>{data?.sessions ?? 0}</b> session{data?.sessions === 1 ? "" : "s"} learned
      </p>
      <ol className="crs-week__dots" aria-label="Study days">
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(week, i);
          const d = data?.days.find((x) => x.date === date);
          const on = Boolean(d?.sessions);
          return (
            <li key={date} className={`${on ? "is-on" : ""}${date === today ? " is-today" : ""}`} title={on ? `${d!.sessions} session${d!.sessions === 1 ? "" : "s"} · ${d!.minutes} min` : "No study"}>
              <span className="crs-week__dot" aria-hidden="true" />
              <span className="crs-week__day">{"MTWTFSS"[i]}</span>
              <span className="sr-only">
                {parse(date).toLocaleDateString(undefined, { weekday: "long" })}: {on ? "studied" : "no study"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function PickUp() {
  const router = useRouter();
  const [data, setData] = useState<Overview["resume"] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void api<Overview>("/api/courses/overview").then((r) => alive && setData(r.ok ? r.data.resume : null));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className="rail-card crs-pick" aria-label="Pick up where you left off">
      <b>Pick up where you left off</b>
      {data === undefined ? (
        <div className="ln-skel" style={{ height: 64 }} />
      ) : data ? (
        <button type="button" className="crs-pick__card" onClick={() => router.push(`/courses/${data.courseId}?lesson=${encodeURIComponent(data.lessonId)}`)}>
          <CourseCover cover={data.cover} className="crs-pick__cover" />
          <span className="crs-pick__text">
            <span className="ln-muted crs-pick__course">{data.courseTitle}</span>
            <b>{data.lessonTitle}</b>
            <span className="ln-muted">
              {data.kind} · {data.minutes} min · {data.progress}% done
            </span>
          </span>
          <Icon name="arrowRight" size={16} />
        </button>
      ) : (
        <Link className="ln-btn ln-btn--secondary ln-btn--sm" href="/home?mode=craft" style={{ alignSelf: "flex-start" }}>
          Start your first course
        </Link>
      )}
    </section>
  );
}

export function MarketPreview({ count = 3 }: { count?: number }) {
  const [items, setItems] = useState<TemplateCard[] | null>(null);
  useEffect(() => {
    let alive = true;
    void api<{ templates: TemplateCard[] }>("/api/marketplace").then((r) => alive && setItems(r.ok ? r.data.templates : []));
    return () => {
      alive = false;
    };
  }, []);
  const pick = (items ?? []).filter((t) => t.featured).concat((items ?? []).filter((t) => !t.featured)).slice(0, count);
  return (
    <section className="rail-card crs-market" aria-label="Marketplace">
      <b>Marketplace</b>
      {!items && <div className="ln-skel" style={{ height: 120 }} />}
      {pick.map((t) => (
        <div key={t.id} className="crs-market__row">
          <CourseCover cover={t.cover} className="crs-market__thumb" />
          <span className="crs-market__text">
            <b>{t.title}</b>
            <span className="ln-muted">
              {t.publisher}
              {t.verified ? " ✓" : ""} · {t.rating ? `★ ${t.rating}` : "New"}
            </span>
          </span>
          <Link className="ln-btn ln-btn--ghost ln-btn--sm" href={`/marketplace/${t.id}`}>
            Preview
          </Link>
        </div>
      ))}
      <Link className="ln-link crs-market__more" href="/marketplace">
        See more →
      </Link>
    </section>
  );
}
