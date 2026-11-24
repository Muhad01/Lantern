import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { score } from "@/lib/feed/score";
import { toFeedTask } from "@/lib/feed/view";
import { zonedParts } from "@/lib/shared/feed";

const Body = z.object({
  title: z.string().trim().min(1, "Give the task a name.").max(160),
  minutes: z.number().int().min(1).max(600).default(20),
});

/** POST /api/feed/tasks: add your own to-do (it stays on the feed until done or dismissed). */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { title, minutes } = await readJson(req, Body);
  const now = new Date();
  const _id = new ObjectId();
  const doc = {
    _id,
    userId: user._id,
    date: zonedParts(user.timeZone || "UTC").date,
    key: `manual:${_id.toHexString()}`,
    kind: "manual" as const,
    title,
    reason: "Added by you",
    minutes,
    score: score("manual", { pinned: true }),
    action: null,
    status: "todo" as const,
    snoozedUntil: null,
    prepare: null,
    preparedRef: null,
    preparedKind: null,
    createdAt: now,
    updatedAt: now,
  };
  const { feedTasks } = await collections();
  await feedTasks.insertOne(doc);
  return json({ task: toFeedTask(doc) }, 201);
});
