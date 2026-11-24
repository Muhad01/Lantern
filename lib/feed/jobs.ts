import "server-only";
import config from "@/config/feed.json";
import { collections, type UserDoc } from "@/lib/server/db";
import { daysBetween, deadlineDate, DEADLINE_KINDS, proactivePrefs, zonedParts } from "@/lib/shared/feed";
import { buildFeed, writeBriefing } from "./build";
import { syncCanvas } from "./deadlines";
import { deliverPending, notify } from "./notify";
import { prepareTop } from "./prepare";

/** Reminder stages: days before the due day. */
const STAGES = [
  { id: "3d", days: 3 },
  { id: "1d", days: 1 },
];

/** Deadline reminders (spec 12 `reminders`): 3 days and 1 day before, once each. */
async function remindDeadlines(user: UserDoc, today: string) {
  const c = await collections();
  const tz = user.timeZone || "UTC";
  const soon = await c.deadlines
    .find({
      userId: user._id,
      confirmed: true,
      rejectedAt: null,
      dueAt: { $gte: new Date(Date.now() - 86_400_000), $lte: new Date(Date.now() + 4 * 86_400_000) },
    })
    .toArray();
  for (const d of soon) {
    const days = daysBetween(today, deadlineDate({ dueAt: d.dueAt.toISOString(), allDay: d.allDay }, tz));
    if (days < 0) continue;
    // The closest stage that applies; earlier stages are skipped once a later one is due.
    const stage = [...STAGES].reverse().find((s) => days <= s.days);
    if (!stage || d.remindersSent.includes(stage.id)) continue;
    await c.deadlines.updateOne({ _id: d._id }, { $addToSet: { remindersSent: { $each: STAGES.filter((s) => s.days >= stage.days).map((s) => s.id) } } });
    const label = DEADLINE_KINDS.find((k) => k.id === d.kind)?.label ?? "Deadline";
    await notify(user, {
      type: "deadlines",
      kind: "reminder",
      title: `${label} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}: ${d.title}`,
      body: d.courseLabel ? `${d.courseLabel}. Your feed has a plan for it.` : "Your feed has a plan for it.",
      href: "/feed",
    });
  }
}

/**
 * Every proactive job for one user, safe to run as often as you like (the hourly cron, and in
 * the background whenever the feed is opened): Canvas sync every 6 h, the daily build at 05:00
 * local time with its briefing, pre-generation within the budget, and reminders.
 * The master switch stops all of it.
 */
export async function runFeedJobs(user: UserDoc, at = new Date()) {
  const p = proactivePrefs(user.proactive);
  if (!p.enabled) return;
  const c = await collections();
  const { date, minutes } = zonedParts(user.timeZone || "UTC", at);

  if (p.sources.canvas) {
    const canvas = await c.integrations.findOne({ userId: user._id, kind: "canvas", status: "connected" });
    if (canvas && (!canvas.lastSyncAt || at.getTime() - canvas.lastSyncAt.getTime() > config.canvasSyncHours * 3_600_000))
      await syncCanvas(user).catch((err) => console.warn("[feed] canvas sync failed", err));
  }

  let day = await c.feedDays.findOne({ userId: user._id, date });
  if (!day && minutes >= config.buildHour * 60) day = await buildFeed(user, at);
  if (!day) return deliverPending(user, at);

  if (!day.briefingNotifiedAt) {
    // Claim first: the cron and a page load may run at the same time.
    const claimed = await c.feedDays.updateOne({ _id: day._id, briefingNotifiedAt: null }, { $set: { briefingNotifiedAt: new Date() } });
    if (claimed.modifiedCount) {
      const briefing = await writeBriefing(user, date);
      const open = await c.feedTasks.countDocuments({ userId: user._id, date, status: "todo" });
      if (open && briefing) await notify(user, { type: "briefing", kind: "reminder", title: "Your plan for today", body: briefing, href: "/feed" });
    }
  }
  if (!day.preparedAt) {
    const claimed = await c.feedDays.updateOne({ _id: day._id, preparedAt: null }, { $set: { preparedAt: new Date() } });
    if (claimed.modifiedCount) await prepareTop(user, date);
  }
  await remindDeadlines(user, date);
  await deliverPending(user, at);
}
