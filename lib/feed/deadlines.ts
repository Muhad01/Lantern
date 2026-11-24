import "server-only";
import { ObjectId } from "mongodb";
import { collections, type DeadlineDoc, type FileDoc, type UserDoc } from "@/lib/server/db";
import { lms } from "@/lib/integrations/lms";
import { generateJson } from "@/lib/study/common";
import { DEADLINE_KIND_IDS, HHMM, proactivePrefs, zonedParts, zonedTime, type Deadline, type DeadlineKind } from "@/lib/shared/feed";
import { notify } from "./notify";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 45_000;

export function toDeadline(d: DeadlineDoc, fileNames: Map<string, string> = new Map()): Deadline {
  const fileId = d.fileId?.toHexString();
  return {
    id: d._id.toHexString(),
    title: d.title,
    kind: d.kind,
    dueAt: d.dueAt.toISOString(),
    allDay: d.allDay,
    course: d.courseLabel,
    source: d.source,
    confirmed: d.confirmed,
    uncertain: d.uncertain,
    ref: fileId ? { fileId, fileName: fileNames.get(fileId) ?? "File", page: d.page } : d.url ? { url: d.url } : null,
  };
}

/** Names that look like a syllabus or course schedule (scanned automatically after upload). */
export const looksLikeSyllabus = (name: string) => /syllab|course[\s_-]*(outline|schedule|calendar|info)|schedule|calendar/i.test(name);

/** Model output → deadline rows (pure, so it can be checked without a database). */
export function normalizeExtracted(
  raw: unknown,
  opts: { tz: string; today: string },
): { course: string | null; items: { title: string; kind: DeadlineKind; dueAt: Date; allDay: boolean; page: number | null; uncertain: boolean }[] } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const course = typeof o.course === "string" && o.course.trim() ? o.course.trim().slice(0, 80) : null;
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 80).flatMap((x) => {
    const it = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const title = typeof it.title === "string" ? it.title.trim().slice(0, 160) : "";
    const date = typeof it.date === "string" ? it.date.trim() : "";
    if (!title || !DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return [];
    if (date < opts.today) return [];
    const time = typeof it.time === "string" && HHMM.test(it.time.trim()) ? it.time.trim() : null;
    const kind = DEADLINE_KIND_IDS.includes(it.kind as DeadlineKind) ? (it.kind as DeadlineKind) : "other";
    const page = Number.isInteger(it.page) && (it.page as number) > 0 ? (it.page as number) : null;
    return [
      {
        title,
        kind,
        allDay: !time,
        dueAt: time ? zonedTime(opts.tz, date, +time.slice(0, 2), +time.slice(3)) : new Date(`${date}T00:00:00Z`),
        page,
        uncertain: it.confidence !== "high" || it.year_guessed === true,
      },
    ];
  });
  return { course, items };
}

/**
 * Spec 12 syllabus upload: the main model reads the file and lists exam, assignment and reading
 * dates. They're saved unconfirmed and the learner confirms them in the review table.
 */
export async function extractDeadlines(user: UserDoc, file: FileDoc): Promise<number> {
  const c = await collections();
  const pages = await c.pages.find({ fileId: file._id }, { projection: { page: 1, text: 1 } }).sort({ page: 1 }).toArray();
  let text = "";
  for (const p of pages) {
    if (text.length > MAX_TEXT) break;
    text += `\n[page ${p.page}]\n${p.text.slice(0, 6000)}`;
  }
  if (!text.trim()) return 0;
  const tz = user.timeZone || "UTC";
  const today = zonedParts(tz).date;

  const out = await generateJson({
    user,
    task: "feed_syllabus",
    instructions: [
      "You extract dated items from a course syllabus or schedule: exams, quizzes, assignments, projects and readings.",
      'JSON: {"course": "course name or code, or null", "items": [{"title", "kind": "exam|quiz|assignment|project|reading|other", "date": "YYYY-MM-DD", "time": "HH:MM" or null, "page": number, "confidence": "high|low", "year_guessed": boolean}]}',
      `Today is ${today}. When the year is missing, pick the one that puts the date in the current or next term and set year_guessed true.`,
      "confidence is low for relative dates (\"week 5\"), ranges, or anything you had to interpret. Readings: title says what to read (e.g. \"Read chapters 3–4\"). Skip office hours, holidays and recurring lectures.",
    ].join("\n"),
    prompt: `FILE: ${file.name}\n${text}`,
    maxOutputTokens: 4000,
  });
  const { course, items } = normalizeExtracted(out, { tz, today });
  const now = new Date();
  let added = 0;
  for (const it of items) {
    const day = it.dueAt.toISOString().slice(0, 10);
    const dup = await c.deadlines.findOne({
      userId: user._id,
      title: { $regex: `^${it.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      dueAt: { $gte: new Date(`${day}T00:00:00Z`), $lt: new Date(Date.parse(`${day}T00:00:00Z`) + 2 * 86_400_000) },
    });
    if (dup) continue;
    await c.deadlines.insertOne({
      _id: new ObjectId(),
      userId: user._id,
      title: it.title,
      kind: it.kind,
      dueAt: it.dueAt,
      allDay: it.allDay,
      courseLabel: course,
      source: "syllabus",
      confirmed: false,
      uncertain: it.uncertain,
      rejectedAt: null,
      fileId: file._id,
      page: it.page,
      url: null,
      externalId: null,
      remindersSent: [],
      createdAt: now,
      updatedAt: now,
    });
    added++;
  }
  await c.files.updateOne({ _id: file._id }, { $unset: { scanDeadlines: "" } });
  if (added)
    await notify(user, {
      type: "deadlines",
      kind: "system",
      title: `${added} date${added === 1 ? "" : "s"} found in ${file.name}`,
      body: "Check them before they go on your plan.",
      href: "/feed/deadlines/review",
    });
  return added;
}

/** Called by the ingestion pipeline when a file is ready. Never throws. */
export async function maybeScanFile(fileId: ObjectId) {
  try {
    const c = await collections();
    const file = await c.files.findOne({ _id: fileId });
    if (!file || file.status !== "ready") return;
    const user = await c.users.findOne({ _id: file.userId });
    if (!user) return;
    const p = proactivePrefs(user.proactive);
    const auto = p.enabled && p.sources.syllabus && looksLikeSyllabus(file.name);
    if (file.scanDeadlines || auto) await extractDeadlines(user, file);
  } catch (err) {
    console.warn("[feed] syllabus scan failed", err);
  }
}

/**
 * Spec 12 `sync_canvas`: upcoming assignments with due dates from every active course. New ones
 * wait in the review table; known ones get their due date updated.
 */
export async function syncCanvas(user: UserDoc): Promise<number> {
  const c = await collections();
  const integration = await c.integrations.findOne({ userId: user._id, kind: "canvas", status: "connected" });
  if (!integration) return 0;
  const list = await lms(user, "canvas", async (p, conn) => {
    const courses = (await p.courses(conn)).slice(0, 20);
    const out: { courseName: string; a: Awaited<ReturnType<typeof p.assignments>>[number] }[] = [];
    for (const course of courses) {
      const as = await p.assignments(conn, course.id).catch(() => []);
      for (const a of as) out.push({ courseName: course.code || course.name, a });
    }
    return out;
  });
  const now = new Date();
  let added = 0;
  for (const { courseName, a } of list) {
    if (!a.dueAt || Number.isNaN(Date.parse(a.dueAt))) continue;
    const r = await c.deadlines.updateOne(
      { userId: user._id, source: "canvas", externalId: `${a.courseId}:${a.id}` },
      {
        $set: { dueAt: new Date(a.dueAt), url: a.url, updatedAt: now },
        $setOnInsert: {
          _id: new ObjectId(),
          title: a.name.slice(0, 160),
          kind: /exam|midterm|final|test\b/i.test(a.name) ? "exam" : /quiz/i.test(a.name) ? "quiz" : "assignment",
          allDay: false,
          courseLabel: courseName.slice(0, 80),
          confirmed: false,
          uncertain: false,
          rejectedAt: null,
          fileId: null,
          page: null,
          remindersSent: [],
          createdAt: now,
        },
      },
      { upsert: true },
    );
    if (r.upsertedCount) added++;
  }
  await c.integrations.updateOne({ _id: integration._id }, { $set: { lastSyncAt: now } });
  if (added)
    await notify(user, {
      type: "deadlines",
      kind: "system",
      title: `${added} new Canvas assignment${added === 1 ? "" : "s"}`,
      body: "Confirm the due dates to add them to your feed.",
      href: "/feed/deadlines/review",
    });
  return added;
}
