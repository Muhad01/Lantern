"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { ACCEPT_ATTR } from "@/lib/shared/composer";
import { DEADLINE_KINDS, type Deadline, type FeedTask, type FeedView, type TaskKind } from "@/lib/shared/feed";

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const ICONS: Record<TaskKind | "prepared", ReactNode> = {
  deadline: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  flashcards: (
    <>
      <rect x="3" y="5" width="14" height="14" rx="2" />
      <path d="M7 3h12a2 2 0 0 1 2 2v12" />
    </>
  ),
  weak: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
    </>
  ),
  plan: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  course: (
    <>
      <path d="m12 2 10 5-10 5L2 7z" />
      <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
    </>
  ),
  inactivity: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  manual: <path d="M20 6 9 17l-5-5" />,
  prepared: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
};

function Icon({ kind, size = 20 }: { kind: keyof typeof ICONS; size?: number }) {
  return (
    <svg className="ln-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {ICONS[kind]}
    </svg>
  );
}

const dayLabel = (d: Deadline) => {
  const date = new Date(d.dueAt);
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", ...(d.allDay ? { timeZone: "UTC" } : {}) };
  const text = date.toLocaleDateString(undefined, opts);
  return d.allDay ? text : `${text}, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
};
const daysAway = (d: Deadline, today: string) => {
  const local = d.allDay
    ? d.dueAt.slice(0, 10)
    : new Date(d.dueAt).toLocaleDateString("en-CA");
  const n = Math.round((Date.parse(`${local}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
};

function TaskCard({ task, onChange }: { task: FeedTask; onChange: (t: FeedTask) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const patch = async (body: Record<string, string>) => {
    setSnoozing(false);
    const r = await api<{ task: FeedTask }>(`/api/feed/tasks/${task.id}`, { method: "PATCH", body });
    if (!r.ok) return toast(r.error, "error");
    onChange(r.data.task);
  };
  const start = async () => {
    setBusy(true);
    const r = await api<{ href: string }>(`/api/feed/tasks/${task.id}/start`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    router.push(r.data.href);
  };
  const done = task.status === "done";
  const a = task.action;
  const primary = task.prepared ? "ln-btn--primary" : "ln-btn--secondary";

  return (
    <article className={`ln-task feed-task${task.prepared ? " ln-task--featured" : ""}${done ? " is-done" : ""}`}>
      <div className="ln-tile feed-task__tile" aria-hidden="true">
        <Icon kind={task.prepared ? "prepared" : task.kind} />
      </div>
      <div className="ln-task__body">
        {task.prepared && (
          <div className="ln-label" style={{ color: "var(--accent-ink)" }}>
            Prepared for you
          </div>
        )}
        <div className="ln-task__title">{task.title}</div>
        <div className="ln-task__reason">{task.reason}</div>
      </div>
      <span className="ln-badge ln-badge--neutral">
        <Icon kind="inactivity" size={12} /> {task.minutes} min
      </span>
      {a && !done && (
        <>
          {a.href && a.external ? (
            <a className={`ln-btn ${primary} ln-btn--sm`} href={a.href} target="_blank" rel="noopener noreferrer">
              {a.label} ↗
            </a>
          ) : a.href ? (
            <Link className={`ln-btn ${primary} ln-btn--sm`} href={a.href}>
              {a.label}
            </Link>
          ) : (
            <button type="button" className={`ln-btn ${primary} ln-btn--sm`} disabled={busy} onClick={() => void start()}>
              {busy ? "Preparing…" : a.label}
            </button>
          )}
        </>
      )}
      <div className="ln-task__acts">
        <button
          type="button"
          className="ln-btn ln-btn--ghost ln-btn--sm"
          aria-label={done ? "Mark not done" : "Mark done"}
          title={done ? "Undo" : "Done"}
          onClick={() => void patch({ status: done ? "todo" : "done" })}
        >
          <Icon kind="manual" size={16} />
        </button>
        {!done && (
          <span className="feed-snooze">
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm"
              aria-label="Snooze"
              aria-expanded={snoozing}
              title="Snooze"
              onClick={() => setSnoozing((s) => !s)}
            >
              <Icon kind="inactivity" size={16} />
            </button>
            {snoozing && (
              <span className="feed-snooze__menu" role="menu">
                <button type="button" role="menuitem" onClick={() => void patch({ snooze: "later" })}>
                  Later today
                </button>
                <button type="button" role="menuitem" onClick={() => void patch({ snooze: "tomorrow" })}>
                  Tomorrow
                </button>
              </span>
            )}
          </span>
        )}
        <button
          type="button"
          className="ln-btn ln-btn--ghost ln-btn--sm"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={() => void patch({ status: "dismissed" })}
        >
          <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </article>
  );
}

function Skeleton() {
  return (
    <div className="feed-skel" aria-busy="true" aria-label="Loading your feed">
      <div className="ln-skel" style={{ height: 72 }} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="ln-task">
          <div className="ln-skel" style={{ width: 40, height: 40, borderRadius: 10 }} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="ln-skel" style={{ height: 14, width: "55%" }} />
            <div className="ln-skel" style={{ height: 12, width: "35%" }} />
          </div>
          <div className="ln-skel" style={{ width: 96, height: 32 }} />
        </div>
      ))}
    </div>
  );
}

function AddTask({ onAdd }: { onAdd: (t: FeedTask) => void }) {
  const [title, setTitle] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const r = await api<{ task: FeedTask }>("/api/feed/tasks", { method: "POST", body: { title: title.trim(), minutes: 20 } });
    if (!r.ok) return toast(r.error, "error");
    setTitle("");
    onAdd(r.data.task);
  };
  return (
    <form className="feed-add" onSubmit={submit}>
      <input
        className="ln-input"
        placeholder="Add a task of your own…"
        aria-label="New task"
        value={title}
        maxLength={160}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" className="ln-btn ln-btn--secondary" disabled={!title.trim()}>
        Add
      </button>
    </form>
  );
}

/** Spec 12 Learning Feed: today's ranked tasks, prepared materials, deadlines, weak spots and the week. */
export default function FeedScreen() {
  const [data, setData] = useState<FeedView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const r = await api<FeedView>(`/api/feed?tz=${encodeURIComponent(tz())}`);
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    const r = await api<FeedView>("/api/feed", { method: "POST", body: { tz: tz() } });
    setRefreshing(false);
    if (r.ok) setData(r.data);
    else toast(r.error, "error");
  };

  const replace = (t: FeedTask) =>
    setData((d) => d && { ...d, tasks: t.status === "dismissed" ? d.tasks.filter((x) => x.id !== t.id) : d.tasks.map((x) => (x.id === t.id ? t : x)) });

  const uploadSyllabus = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    toast(`Uploading ${file.name}…`, "info");
    const res = await fetch("/api/files", { method: "POST", body: form, credentials: "same-origin" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { file?: { id: string }; error?: string } | null;
    if (!res?.ok || !body?.file) return toast(body?.error ?? "Upload failed.", "error");
    const r = await api<{ queued: boolean; added: number }>("/api/deadlines/scan", { method: "POST", body: { fileId: body.file.id } });
    if (!r.ok) return toast(r.error, "error");
    toast("Got it. Lumi is reading your syllabus; the dates will show up for review in a minute or two.", "info", 7000);
  };

  const heading = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const open = data?.tasks.filter((t) => t.status === "todo") ?? [];
  const prepared = open.filter((t) => t.prepared);
  const rest = open.filter((t) => !t.prepared);
  const doneList = data?.tasks.filter((t) => t.status === "done") ?? [];
  const snoozed = data?.tasks.filter((t) => t.status === "snoozed") ?? [];
  const empty = data && !data.tasks.length && !data.deadlines.length && !data.pendingReview;
  const totalMinutes = open.reduce((s, t) => s + t.minutes, 0);

  return (
    <div className="page feed">
      <div className="feed__main">
        <header className="feed__head">
          <div>
            <h1 className="h-title" style={{ margin: 0 }}>
              Today
            </h1>
            <span className="ln-muted">
              {heading}
              {open.length > 0 && ` · ${open.length} task${open.length === 1 ? "" : "s"}, about ${totalMinutes} min`}
            </span>
          </div>
          {data && (
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={refreshing} onClick={() => void refresh()}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          )}
        </header>

        {error && !data && <p className="ln-muted">{error}</p>}
        {!data && !error && <Skeleton />}

        {data && (
          <>
            {!data.proactive && (
              <div className="feed-note">
                Proactive features are off, so this is a plain to-do list.{" "}
                <Link className="ln-link" href="/settings/notifications">
                  Turn them on
                </Link>
              </div>
            )}
            {data.proactive && data.briefing && open.length > 0 && (
              <div className="feed-brief">
                <svg className="ln-lumi ln-lumi--float" viewBox="0 0 66 72" width="44" height="50" role="img" aria-label="Lumi">
                  <circle className="glow" cx="32" cy="38" r="27" />
                  <path className="line" d="M24 15 Q32 3 40 15" />
                  <rect className="line body" x="20" y="14" width="24" height="7" rx="3.5" />
                  <rect className="line body" x="14" y="21" width="36" height="39" rx="12" />
                  <ellipse className="core" cx="32" cy="32" rx="6" ry="7" />
                  <circle className="face" cx="26" cy="45" r="2.2" />
                  <circle className="face" cx="38" cy="45" r="2.2" />
                  <path className="line" d="M28 50.5 Q32 54 36 50.5" />
                  <path className="line" d="M14 44 L7 49" />
                  <path className="line" d="M50 44 L57 49" />
                  <rect className="line body" x="23" y="60" width="18" height="5" rx="2.5" />
                </svg>
                <p style={{ margin: 0 }}>{data.briefing}</p>
              </div>
            )}
            {data.pendingReview > 0 && (
              <Link className="feed-review" href="/feed/deadlines/review">
                <b>
                  {data.pendingReview} date{data.pendingReview === 1 ? "" : "s"} to review
                </b>
                <span className="ln-muted">Confirm them to add them to your plan →</span>
              </Link>
            )}

            {empty && data.proactive && (
              <div className="ln-card feed-empty">
                <p style={{ margin: 0 }}>Nothing planned yet. Upload a syllabus or connect Canvas and I&apos;ll build your plan.</p>
                <div className="ln-row">
                  <button type="button" className="ln-btn ln-btn--primary" onClick={() => fileInput.current?.click()}>
                    Upload a syllabus
                  </button>
                  <Link className="ln-btn ln-btn--secondary" href="/settings/integrations">
                    Connect Canvas
                  </Link>
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  hidden
                  accept={ACCEPT_ATTR}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void uploadSyllabus(f);
                  }}
                />
              </div>
            )}

            {prepared.length > 0 && (
              <section className="feed-sec" aria-label="Prepared for you">
                <span className="ln-label">Prepared for you</span>
                {prepared.map((t) => (
                  <TaskCard key={t.id} task={t} onChange={replace} />
                ))}
              </section>
            )}
            {rest.length > 0 && (
              <section className="feed-sec" aria-label="Tasks">
                {prepared.length > 0 && <span className="ln-label">Also today</span>}
                {rest.map((t) => (
                  <TaskCard key={t.id} task={t} onChange={replace} />
                ))}
              </section>
            )}
            {!empty && !open.length && <p className="ln-muted">All clear for today. Nice work.</p>}

            <AddTask onAdd={(t) => setData((d) => d && { ...d, tasks: [...d.tasks, t] })} />

            {(snoozed.length > 0 || doneList.length > 0) && (
              <details className="feed-later">
                <summary className="ln-muted">
                  {[doneList.length && `${doneList.length} done`, snoozed.length && `${snoozed.length} snoozed`].filter(Boolean).join(" · ")}
                </summary>
                <div className="feed-sec">
                  {[...doneList, ...snoozed].map((t) => (
                    <TaskCard key={t.id} task={t} onChange={replace} />
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </div>

      {data && (
        <aside className="feed__rail">
          <div className="rail-card">
            <b>Upcoming deadlines</b>
            {data.deadlines.length ? (
              <div className="feed-timeline">
                {data.deadlines.map((d, i) => (
                  <div key={d.id} className="feed-timeline__item">
                    <span className="ln-dot" style={{ background: i === 0 ? "var(--primary)" : "var(--border-strong)" }} />
                    <b>{d.title}</b>
                    <div className="ln-muted">
                      {DEADLINE_KINDS.find((k) => k.id === d.kind)?.label} · {dayLabel(d)} · {daysAway(d, data.date)}
                      {d.course ? ` · ${d.course}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <span className="ln-muted" style={{ fontSize: 13 }}>
                No dates yet.
              </span>
            )}
            <Link className="ln-link" style={{ fontSize: 13 }} href="/feed/deadlines/review">
              {data.pendingReview ? `Review ${data.pendingReview} new date${data.pendingReview === 1 ? "" : "s"}` : "Manage dates"}
            </Link>
          </div>

          {data.weak.length > 0 && (
            <div className="rail-card">
              <b>Weak spots</b>
              {data.weak.map((w) => {
                const pct = w.mastery == null ? null : Math.round(w.mastery * 100);
                const row = (
                  <>
                    <div className="feed-weak__row">
                      <span>{w.topic}</span>
                      <span className="ln-muted">{pct == null ? "new" : `${pct}%`}</span>
                    </div>
                    <div className="bar">
                      <i
                        style={{
                          width: `${pct ?? 30}%`,
                          background: pct == null || pct < 50 ? "var(--danger)" : pct < 65 ? "var(--accent)" : "var(--primary)",
                        }}
                      />
                    </div>
                  </>
                );
                return w.href ? (
                  <Link key={w.topic} className="feed-weak" href={w.href} title={w.detail}>
                    {row}
                  </Link>
                ) : (
                  <div key={w.topic} className="feed-weak" title={w.detail}>
                    {row}
                  </div>
                );
              })}
            </div>
          )}

          <div className="rail-card">
            <b>This week</b>
            <div className="feed-week">
              {data.week.map((d) => {
                const dt = new Date(`${d.date}T00:00:00Z`);
                const label = dt.toLocaleDateString(undefined, { weekday: "narrow", timeZone: "UTC" });
                const parts = [
                  d.studied ? "studied" : null,
                  d.planned ? `${d.planned} planned` : null,
                  d.deadlines ? `${d.deadlines} deadline${d.deadlines === 1 ? "" : "s"}` : null,
                ].filter(Boolean);
                return (
                  <span
                    key={d.date}
                    className={`feed-week__day${d.date === data.date ? " is-today" : ""}`}
                    title={`${dt.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}${parts.length ? `: ${parts.join(", ")}` : ""}`}
                  >
                    {label}
                    <span className={`feed-week__dot${d.studied ? " is-studied" : ""}`}>{dt.getUTCDate()}</span>
                    <span className="feed-week__marks" aria-hidden="true">
                      {d.deadlines > 0 && <i className="is-deadline" />}
                      {d.planned > 0 && <i />}
                    </span>
                  </span>
                );
              })}
            </div>
            <span className="ln-muted feed-week__legend">
              <i className="is-studied" /> studied · <i className="is-deadline" /> deadline · <i /> planned
            </span>
          </div>
        </aside>
      )}
    </div>
  );
}
