import "server-only";
import { ObjectId } from "mongodb";
import config from "@/config/feed.json";
import { collections, type FeedDayDoc, type FeedTaskDoc, type PrepareSpec, type UserDoc } from "@/lib/server/db";
import { runText } from "@/lib/ai/generate";
import { rescheduleMissed } from "@/lib/study/plan";
import { materialHref, PLAN_ACTIVITY_LABEL } from "@/lib/shared/study";
import {
  daysBetween,
  deadlineDate,
  DEADLINE_KINDS,
  proactivePrefs,
  zonedParts,
  type FeedAction,
  type ProactivePrefs,
  type TaskKind,
} from "@/lib/shared/feed";
import { related, score, type Signals } from "./score";

type Candidate = {
  key: string;
  kind: TaskKind;
  title: string;
  reason: string;
  minutes: number;
  signals: Signals;
  action: FeedAction | null;
  prepare: PrepareSpec | null;
  planItemId?: ObjectId;
};

const when = (days: number) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
const kindLabel = (k: string) => DEADLINE_KINDS.find((d) => d.id === k)?.label ?? "Due";

/** Everything that could go on today's feed, from the sources the user left on. */
async function gather(user: UserDoc, p: ProactivePrefs, tz: string, today: string, at: Date): Promise<Candidate[]> {
  const c = await collections();
  const out: Candidate[] = [];

  // ---- Weak topics (quiz results) with their mastery ----
  const mastery = new Map(
    (await c.topicMastery.find({ userId: user._id }).toArray()).map((m) => [m.topic.toLowerCase(), m.mastery]),
  );
  const spots = p.sources.quiz
    ? await c.weakSpots.find({ userId: user._id, resolvedAt: null }).sort({ createdAt: -1 }).limit(8).toArray()
    : [];
  const quizzes = spots.length
    ? await c.materials
        .find({ _id: { $in: [...new Set(spots.map((s) => s.source.materialId))] } }, { projection: { title: 1, sourceFileIds: 1 } })
        .toArray()
    : [];
  const quizById = new Map(quizzes.map((q) => [q._id.toHexString(), q]));
  const weak = spots.map((s) => {
    const q = quizById.get(s.source.materialId.toHexString());
    return {
      spot: s,
      label: `${s.topic} ${q?.title ?? ""}`,
      mastery: mastery.get(s.topic.toLowerCase()) ?? 0.5,
      fileIds: q?.sourceFileIds ?? [],
    };
  });

  // ---- Deadlines (confirmed only) ----
  const horizon = new Date(at.getTime() + config.deadlineWindowDays * 86_400_000);
  const deadlines = await c.deadlines
    .find({ userId: user._id, confirmed: true, rejectedAt: null, dueAt: { $gte: new Date(at.getTime() - 2 * 86_400_000), $lte: horizon } })
    .sort({ dueAt: 1 })
    .limit(30)
    .toArray();
  for (const d of deadlines) {
    if (d.source === "canvas" ? !p.sources.canvas : d.source === "syllabus" ? !p.sources.syllabus : false) continue;
    const day = deadlineDate({ dueAt: d.dueAt.toISOString(), allDay: d.allDay }, tz);
    const days = daysBetween(today, day);
    if (days < 0) continue;
    const context = `${d.title} ${d.courseLabel ?? ""}`;
    const rel = weak.filter((w) => related(w.label, context));
    const weakest = rel.length ? Math.min(...rel.map((w) => w.mastery)) : null;
    const reason = [`${kindLabel(d.kind)} ${when(days)}`, d.courseLabel, rel.length ? "weak topic" : null].filter(Boolean).join(" · ");
    const base = { key: `deadline:${d._id.toHexString()}`, kind: "deadline" as const, reason, signals: { daysUntil: days, mastery: weakest } };
    if (d.kind === "exam" || d.kind === "quiz") {
      out.push({
        ...base,
        title: `Review for ${d.title}`,
        minutes: 15,
        action: { label: "Start review session", href: null },
        prepare: {
          kind: "session",
          title: `Review: ${d.title}`,
          topics: rel.length ? rel.map((w) => w.spot.topic) : [d.title],
          fileIds: d.fileId ? [d.fileId] : [...new Set(rel.flatMap((w) => w.fileIds.map(String)))].map((i) => new ObjectId(i)),
        },
      });
    } else if (d.kind === "reading") {
      out.push({
        ...base,
        title: d.title,
        minutes: 20,
        action: d.fileId
          ? { label: d.page ? `Read from page ${d.page}` : "Open the reading", href: `/files/${d.fileId.toHexString()}${d.page ? `?page=${d.page}` : ""}` }
          : null,
        prepare: null,
      });
    } else {
      const dayName = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
      out.push({
        ...base,
        title: d.kind === "other" ? d.title : `Finish ${d.title} (due ${dayName})`,
        minutes: d.kind === "other" ? 20 : 45,
        action: d.url ? { label: d.source === "canvas" ? "Open in Canvas" : "Open", href: d.url, external: true } : null,
        prepare: null,
      });
    }
  }

  // ---- Weak spots → short quizzes ----
  for (const w of weak.slice(0, 3)) {
    out.push({
      key: `weak:${w.spot._id.toHexString()}`,
      kind: "weak",
      title: `Quiz yourself on ${w.spot.topic}`,
      reason: `Weak spot · ${w.spot.detail}`,
      minutes: 10,
      signals: { mastery: w.mastery },
      action: { label: "Take 5-question quiz", href: null },
      prepare: { kind: "quiz", title: `${w.spot.topic}: 5-question check`, topics: [w.spot.topic], fileIds: w.fileIds },
    });
  }

  // ---- Flashcards due (FSRS) ----
  if (p.sources.flashcards) {
    const due = await c.flashcards
      .aggregate<{ _id: ObjectId; due: number }>([
        { $match: { userId: user._id, dueAt: { $lte: at } } },
        { $group: { _id: "$deckId", due: { $sum: 1 } } },
        { $sort: { due: -1 } },
        { $limit: 3 },
      ])
      .toArray();
    const decks = due.length
      ? await c.materials.find({ _id: { $in: due.map((d) => d._id) }, userId: user._id }, { projection: { title: 1 } }).toArray()
      : [];
    const title = new Map(decks.map((d) => [d._id.toHexString(), d.title]));
    for (const d of due) {
      const name = title.get(d._id.toHexString());
      if (!name) continue;
      out.push({
        key: `deck:${d._id.toHexString()}`,
        kind: "flashcards",
        title: `Review ${d.due} flashcard${d.due === 1 ? "" : "s"}`,
        reason: `${name} · spaced repetition`,
        minutes: Math.max(3, Math.ceil(d.due * 0.4)),
        signals: {},
        action: { label: `Review ${d.due} flashcard${d.due === 1 ? "" : "s"}`, href: materialHref("flashcards", d._id.toHexString()) },
        prepare: null,
      });
    }
  }

  // ---- Study planner (`reschedule_plan` runs first) ----
  if (p.sources.planner) {
    const plans = await c.materials.find({ userId: user._id, kind: "plan" }).toArray();
    for (const plan of plans) await rescheduleMissed(plan, today);
    const items = await c.planItems.find({ userId: user._id, date: today, status: "todo" }).sort({ position: 1 }).limit(10).toArray();
    const planTitle = new Map(plans.map((pl) => [pl._id.toHexString(), pl.title]));
    for (const it of items) {
      const overdue = it.rescheduledFrom ? daysBetween(it.rescheduledFrom, today) : 0;
      out.push({
        key: `plan:${it._id.toHexString()}`,
        kind: "plan",
        title: it.topic,
        reason: [PLAN_ACTIVITY_LABEL[it.activity], planTitle.get(it.planId.toHexString()), overdue ? "moved from a missed day" : null]
          .filter(Boolean)
          .join(" · "),
        minutes: it.minutes,
        signals: { overdueDays: overdue },
        action: { label: "Open plan", href: materialHref("plan", it.planId.toHexString()) },
        prepare: null,
        planItemId: it._id,
      });
    }
  }

  // ---- Courses: next lesson, or an inactivity nudge ----
  if (p.sources.courses || p.sources.inactivity) {
    const courses = await c.courses.find({ userId: user._id, status: "active" }).sort({ updatedAt: -1 }).limit(10).toArray();
    const done = courses.length
      ? await c.courseLessons
          .find({ courseId: { $in: courses.map((x) => x._id) }, completedAt: { $ne: null } }, { projection: { courseId: 1, lessonId: 1 } })
          .toArray()
      : [];
    const doneSet = new Set(done.map((d) => `${d.courseId.toHexString()}:${d.lessonId}`));
    for (const course of courses) {
      const lessons = course.units.flatMap((u) => u.lessons);
      const next = lessons.find((l) => !doneSet.has(`${course._id.toHexString()}:${l.id}`));
      if (!next) continue;
      const last = course.lastOpenedAt ?? course.createdAt;
      const idle = daysBetween(zonedParts(tz, last).date, today);
      const action = { label: "Continue course", href: `/courses/${course._id.toHexString()}` };
      const key = `course:${course._id.toHexString()}`;
      if (p.sources.inactivity && idle >= config.inactivityDays) {
        out.push({
          key,
          kind: "inactivity",
          title: `You haven't studied ${course.title} in ${idle} days`,
          reason: `Next: ${next.title}`,
          minutes: next.minutes,
          signals: { idleDays: idle },
          action,
          prepare: null,
        });
      } else if (p.sources.courses) {
        const completed = lessons.filter((l) => doneSet.has(`${course._id.toHexString()}:${l.id}`)).length;
        out.push({
          key,
          kind: "course",
          title: `Next lesson: ${next.title}`,
          reason: `${course.title} · ${completed}/${lessons.length} lessons`,
          minutes: next.minutes,
          signals: { idleDays: idle },
          action,
          prepare: null,
        });
      }
    }
  }
  return out;
}

/** A plain-words briefing, used until (or instead of) the fast model's. */
export function templateBriefing(tasks: Pick<FeedTaskDoc, "title" | "reason" | "minutes" | "kind">[]): string {
  if (!tasks.length) return "Nothing urgent today. A good day to get ahead, or to rest.";
  const exam = tasks.find((t) => t.kind === "deadline" && /^(Exam|Quiz) /.test(t.reason));
  const total = tasks.slice(0, 3).reduce((s, t) => s + t.minutes, 0);
  // "Exam in 3 days · HCI" → "Your HCI midterm is in 3 days."
  const first = exam ? `${exam.title.replace(/^Review for /, "Your ")} is ${exam.reason.split(" · ")[0].replace(/^\S+\s/, "")}. ` : "";
  const list = tasks
    .slice(0, 2)
    .map((t) => t.title.charAt(0).toLowerCase() + t.title.slice(1))
    .join(" and ");
  return `${first}Today: ${list}. About ${total} minutes in all.`;
}

/**
 * Spec 12 `build_daily_feed`: computes today's tasks, ranks them deterministically and saves
 * them, keeping what the learner already did (done, snoozed, dismissed) and prepared materials.
 */
export async function buildFeed(user: UserDoc, at = new Date()): Promise<FeedDayDoc> {
  const c = await collections();
  const tz = user.timeZone || "UTC";
  const today = zonedParts(tz, at).date;
  const p = proactivePrefs(user.proactive);
  const now = new Date();

  // Manual to-dos carry over until they're done or dismissed.
  await c.feedTasks.updateMany(
    { userId: user._id, kind: "manual", status: { $in: ["todo", "snoozed"] }, date: { $lt: today } },
    { $set: { date: today, status: "todo", snoozedUntil: null } },
  );

  const candidates = p.enabled ? await gather(user, p, tz, today, at) : [];
  const ranked = candidates
    .map((cand) => ({ ...cand, score: score(cand.kind, cand.signals) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, config.maxTasks);

  for (const t of ranked) {
    await c.feedTasks.updateOne(
      { userId: user._id, date: today, key: t.key },
      {
        $set: {
          kind: t.kind,
          title: t.title,
          reason: t.reason,
          minutes: t.minutes,
          score: t.score,
          action: t.action,
          prepare: t.prepare,
          planItemId: t.planItemId ?? null,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: new ObjectId(),
          status: "todo",
          snoozedUntil: null,
          preparedRef: null,
          preparedKind: null,
          createdAt: now,
        },
      },
      { upsert: true },
    );
  }
  // Tasks whose reason went away (cards reviewed, deadline removed…), unless already prepared.
  await c.feedTasks.deleteMany({
    userId: user._id,
    date: today,
    status: "todo",
    kind: { $ne: "manual" },
    preparedRef: null,
    key: { $nin: ranked.map((t) => t.key) },
  });

  const briefing = p.enabled ? templateBriefing(ranked) : "";
  const day = await c.feedDays.findOneAndUpdate(
    { userId: user._id, date: today },
    {
      $set: { builtAt: now },
      $setOnInsert: { _id: new ObjectId(), briefing, preparedAt: null, prepareSpentUsd: 0, briefingNotifiedAt: null },
    },
    { upsert: true, returnDocument: "after" },
  );
  return day!;
}

/** The two-sentence briefing at the top of the feed, written by the fast model. */
export async function writeBriefing(user: UserDoc, date: string): Promise<string | null> {
  const c = await collections();
  const tasks = await c.feedTasks.find({ userId: user._id, date, status: "todo" }).sort({ score: -1 }).limit(4).toArray();
  const fallback = templateBriefing(tasks);
  let text = fallback;
  if (tasks.length) {
    try {
      const r = await runText({
        user,
        slot: "fast",
        task: "feed_briefing",
        instructions:
          "You are Lumi, a warm study coach. Write exactly two short sentences for the top of the learner's day: the most pressing reason (an exam, a weak topic) first, then what to do today with rough minutes. No greeting, no lists, no emoji.",
        prompt: `Today is ${date}. Tasks in priority order:\n${tasks.map((t) => `- ${t.title} (${t.reason}; ${t.minutes} min)`).join("\n")}`,
        maxOutputTokens: 160,
      });
      const clean = r.text.replace(/\s+/g, " ").trim().slice(0, 400);
      if (clean) text = clean;
    } catch {
      // No provider or a provider error: the template stays.
    }
  }
  await c.feedDays.updateOne({ userId: user._id, date }, { $set: { briefing: text } });
  return text;
}
