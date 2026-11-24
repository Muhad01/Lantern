import "server-only";
import { ObjectId } from "mongodb";
import { collections, type FeedTaskDoc, type UserDoc } from "@/lib/server/db";
import { materialHref } from "@/lib/shared/study";
import { addDays, deadlineDate, proactivePrefs, type FeedTask, type FeedView } from "@/lib/shared/feed";
import { toDeadline } from "./deadlines";
import { preparedHref } from "./prepare";

export function toFeedTask(t: FeedTaskDoc, now = new Date()): FeedTask {
  const href = preparedHref(t);
  // A "later today" snooze that has run out shows as a normal task again.
  const status = t.status === "snoozed" && t.snoozedUntil && t.snoozedUntil <= now ? "todo" : t.status;
  return {
    id: t._id.toHexString(),
    kind: t.kind,
    title: t.title,
    reason: t.reason,
    minutes: t.minutes,
    score: t.score,
    action: t.action && href ? { ...t.action, href } : t.action,
    status,
    snoozedUntil: status === "snoozed" ? (t.snoozedUntil?.toISOString() ?? null) : null,
    prepared: t.preparedRef && t.prepare ? { kind: t.prepare.kind, title: t.prepare.title } : null,
  };
}

export async function fileNameMap(ids: (ObjectId | null)[]) {
  const list = [...new Set(ids.filter((i): i is ObjectId => Boolean(i)).map(String))].map((i) => new ObjectId(i));
  if (!list.length) return new Map<string, string>();
  const { files } = await collections();
  const docs = await files.find({ _id: { $in: list } }, { projection: { name: 1 } }).toArray();
  return new Map(docs.map((f) => [f._id.toHexString(), f.name]));
}

/** Everything the /feed page shows for one local day. */
export async function feedView(user: UserDoc, date: string): Promise<FeedView> {
  const c = await collections();
  const tz = user.timeZone || "UTC";
  const p = proactivePrefs(user.proactive);
  const now = new Date();

  const [day, tasks, upcoming, pendingReview, spots, mastery] = await Promise.all([
    c.feedDays.findOne({ userId: user._id, date }),
    c.feedTasks.find({ userId: user._id, date, status: { $ne: "dismissed" } }).sort({ score: -1, createdAt: 1 }).toArray(),
    c.deadlines
      .find({ userId: user._id, confirmed: true, rejectedAt: null, dueAt: { $gte: new Date(now.getTime() - 86_400_000) } })
      .sort({ dueAt: 1 })
      .limit(40)
      .toArray(),
    c.deadlines.countDocuments({ userId: user._id, confirmed: false, rejectedAt: null }),
    c.weakSpots.find({ userId: user._id, resolvedAt: null }).sort({ createdAt: -1 }).limit(6).toArray(),
    c.topicMastery.find({ userId: user._id, mastery: { $lt: 0.7 } }).sort({ mastery: 1 }).limit(6).toArray(),
  ]);
  const names = await fileNameMap(upcoming.map((d) => d.fileId));
  const deadlines = upcoming.map((d) => toDeadline(d, names)).filter((d) => deadlineDate(d, tz) >= date);

  // Weak spots: lowest mastery first, then open weak spots without a score yet.
  const masteryOf = new Map(mastery.map((m) => [m.topic.toLowerCase(), m.mastery]));
  const weak: FeedView["weak"] = [];
  const seen = new Set<string>();
  for (const s of spots) {
    const k = s.topic.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    weak.push({
      topic: s.topic,
      mastery: masteryOf.get(k) ?? null,
      detail: s.detail,
      href: materialHref(s.source.kind === "quiz" ? "quiz" : "gap_report", s.source.materialId.toHexString()),
    });
  }
  for (const m of mastery) {
    if (seen.has(m.topic.toLowerCase())) continue;
    weak.push({ topic: m.topic, mastery: m.mastery, detail: "From your quiz results", href: null });
  }
  weak.sort((a, b) => (a.mastery ?? 0.5) - (b.mastery ?? 0.5));

  // This week, Monday first.
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - weekday));
  const [studied, planned] = await Promise.all([
    c.studyDays.find({ userId: user._id, date: { $in: days } }, { projection: { date: 1 } }).toArray(),
    c.planItems
      .aggregate<{ _id: string; n: number }>([
        { $match: { userId: user._id, date: { $in: days } } },
        { $group: { _id: "$date", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const studiedSet = new Set(studied.map((s) => s.date));
  const plannedBy = new Map(planned.map((x) => [x._id, x.n]));
  const week = days.map((d) => ({
    date: d,
    studied: studiedSet.has(d),
    deadlines: deadlines.filter((x) => deadlineDate(x, tz) === d).length,
    planned: plannedBy.get(d) ?? 0,
  }));

  return {
    date,
    briefing: day?.briefing ?? "",
    proactive: p.enabled,
    tasks: tasks.map((t) => toFeedTask(t, now)).filter((t) => (p.enabled ? true : t.kind === "manual")),
    deadlines: deadlines.slice(0, 8),
    pendingReview,
    weak: weak.slice(0, 6),
    week,
  };
}
