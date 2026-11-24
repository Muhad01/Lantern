// Learning Feed & proactive agent vocabulary (spec 12), shared by the browser and the server.

export const FEED_SOURCES = [
  { id: "syllabus", label: "Syllabus dates", hint: "Find exam, assignment and reading dates in syllabi you upload." },
  { id: "canvas", label: "Canvas assignments", hint: "Pull assignments and due dates every 6 hours." },
  { id: "planner", label: "Study planner", hint: "Today's plan tasks; missed ones move forward overnight." },
  { id: "flashcards", label: "Flashcards due", hint: "Decks with cards due for spaced repetition." },
  { id: "quiz", label: "Quiz weak spots", hint: "Topics you missed in quizzes become review tasks." },
  { id: "courses", label: "Course next lesson", hint: "The next lesson in courses you're taking." },
  { id: "inactivity", label: "Inactivity nudges", hint: "\"You haven't studied Linear Algebra in 5 days.\"" },
] as const;
export type FeedSource = (typeof FEED_SOURCES)[number]["id"];

export const NOTIFY_TYPES = [
  { id: "briefing", label: "Morning briefing", hint: "Your plan for the day, once it's ready." },
  { id: "deadlines", label: "Deadline reminders", hint: "3 days and 1 day before an exam or due date." },
  { id: "prepared", label: "Prepared materials", hint: "When a review session or quiz is ready for you." },
] as const;
export type NotifyType = (typeof NOTIFY_TYPES)[number]["id"];

export interface ProactivePrefs {
  /** Master switch. Off = no feed building, no pre-generation, no reminders. */
  enabled: boolean;
  sources: Record<FeedSource, boolean>;
  /** Pre-generate materials for the top tasks (spends the user's API credits). */
  prepare: boolean;
  prepareCapUsd: number;
  push: boolean;
  email: boolean;
  /** "HH:MM" local time; no pushes or emails between start and end. */
  quietStart: string;
  quietEnd: string;
  types: Record<NotifyType, boolean>;
}

export const DEFAULT_PROACTIVE: ProactivePrefs = {
  enabled: true,
  sources: { syllabus: true, canvas: true, planner: true, flashcards: true, quiz: true, courses: true, inactivity: true },
  prepare: true,
  prepareCapUsd: 0.1,
  push: false,
  email: false,
  quietStart: "22:00",
  quietEnd: "08:00",
  types: { briefing: true, deadlines: true, prepared: true },
};

type StoredPrefs = Partial<Omit<ProactivePrefs, "sources" | "types">> & {
  sources?: Partial<ProactivePrefs["sources"]>;
  types?: Partial<ProactivePrefs["types"]>;
};

/** Stored (possibly partial) preferences merged over the defaults. */
export function proactivePrefs(p?: StoredPrefs | null): ProactivePrefs {
  return {
    ...DEFAULT_PROACTIVE,
    ...p,
    sources: { ...DEFAULT_PROACTIVE.sources, ...p?.sources },
    types: { ...DEFAULT_PROACTIVE.types, ...p?.types },
  };
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);

/** Whether `minute` (minutes since local midnight) falls in quiet hours; the range may wrap midnight. */
export function inQuietHours(start: string, end: string, minute: number): boolean {
  const s = minutesOf(start);
  const e = minutesOf(end);
  if (s === e) return false;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

// ---------- Time zones ----------

export function validTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Local date ("YYYY-MM-DD") and minutes since local midnight of an instant in a time zone. */
export function zonedParts(tz: string, at = new Date()): { date: string; minutes: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  return { date, minutes: +get("hour") * 60 + +get("minute"), weekday: new Date(`${date}T00:00:00Z`).getUTCDay() };
}

/** The instant of a local wall-clock time ("YYYY-MM-DD", hour, minute) in a time zone. */
export function zonedTime(tz: string, date: string, hour = 0, minute = 0): Date {
  const wall = Date.parse(`${date}T00:00:00Z`) + (hour * 60 + minute) * 60_000;
  let t = wall;
  // Two passes settle the offset, including across DST changes.
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(tz, new Date(t));
    const shown = Date.parse(`${p.date}T00:00:00Z`) + p.minutes * 60_000;
    t += wall - shown;
  }
  return new Date(t);
}

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// ---------- Deadlines ----------

export const DEADLINE_KINDS = [
  { id: "exam", label: "Exam" },
  { id: "quiz", label: "Quiz" },
  { id: "assignment", label: "Assignment" },
  { id: "project", label: "Project" },
  { id: "reading", label: "Reading" },
  { id: "other", label: "Other" },
] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number]["id"];
export const DEADLINE_KIND_IDS = DEADLINE_KINDS.map((k) => k.id) as [DeadlineKind, ...DeadlineKind[]];

export interface Deadline {
  id: string;
  title: string;
  kind: DeadlineKind;
  /** ISO instant; for all-day items, UTC midnight of the day. */
  dueAt: string;
  allDay: boolean;
  course: string | null;
  source: "syllabus" | "canvas" | "manual";
  confirmed: boolean;
  /** The AI wasn't sure about the date (highlighted amber in the review table). */
  uncertain: boolean;
  /** Where it came from: a file page (syllabus) or a Canvas link. */
  ref: { fileId: string; fileName: string; page: number | null } | { url: string } | null;
}

/** The local calendar day a deadline falls on. */
export function deadlineDate(d: Pick<Deadline, "dueAt" | "allDay">, tz: string): string {
  return d.allDay ? d.dueAt.slice(0, 10) : zonedParts(tz, new Date(d.dueAt)).date;
}

// ---------- Feed ----------

export type TaskKind = "deadline" | "flashcards" | "weak" | "plan" | "course" | "inactivity" | "manual";
export type TaskStatus = "todo" | "done" | "snoozed" | "dismissed";

export interface FeedAction {
  label: string;
  /** Where the button goes; null = prepare it first (POST …/start). */
  href: string | null;
  external?: boolean;
}

export interface FeedTask {
  id: string;
  kind: TaskKind;
  title: string;
  reason: string;
  minutes: number;
  score: number;
  action: FeedAction | null;
  status: TaskStatus;
  snoozedUntil: string | null;
  /** A material pre-generated for this task (opens instantly). */
  prepared: { kind: "quiz" | "session"; title: string } | null;
}

export interface FeedView {
  date: string;
  briefing: string;
  proactive: boolean;
  tasks: FeedTask[];
  deadlines: Deadline[];
  pendingReview: number;
  weak: { topic: string; mastery: number | null; detail: string; href: string | null }[];
  week: { date: string; studied: boolean; deadlines: number; planned: number }[];
}
