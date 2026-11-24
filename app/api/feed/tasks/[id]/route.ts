import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseObjectId } from "@/lib/study/common";
import { toFeedTask } from "@/lib/feed/view";
import { addDays, zonedParts, zonedTime } from "@/lib/shared/feed";
import config from "@/config/feed.json";

const Body = z.union([
  z.object({ status: z.enum(["todo", "done", "dismissed"]) }),
  z.object({ snooze: z.enum(["later", "tomorrow"]) }),
]);

/** PATCH /api/feed/tasks/:id: done ✓, undo, dismiss, or snooze (later today / tomorrow). */
export const PATCH = handler(async (req, ctx: RouteContext<"/api/feed/tasks/[id]">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  const { feedTasks, planItems } = await collections();
  const task = await feedTasks.findOne({ _id: parseObjectId((await ctx.params).id), userId: user._id });
  if (!task) throw new HttpError(404, "That task is no longer on your feed.");

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if ("status" in body) {
    set.status = body.status;
    set.snoozedUntil = null;
    // Ticking a plan task ticks the plan item too.
    if (task.planItemId && body.status !== "dismissed")
      await planItems.updateOne({ _id: task.planItemId, userId: user._id }, { $set: { status: body.status === "done" ? "done" : "todo" } });
  } else {
    const tz = user.timeZone || "UTC";
    const today = zonedParts(tz).date;
    set.status = "snoozed";
    set.snoozedUntil =
      body.snooze === "later" ? new Date(Date.now() + 3 * 3_600_000) : zonedTime(tz, addDays(today, 1), config.buildHour);
  }
  const updated = await feedTasks.findOneAndUpdate({ _id: task._id }, { $set: set }, { returnDocument: "after" });
  return json({ task: toFeedTask(updated!) });
});
