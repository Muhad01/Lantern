import { connection } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId, toActivity } from "@/lib/server/activities";
import { deleteVideoFiles } from "@/lib/video/pipeline";

type Ctx = RouteContext<"/api/activities/[id]">;

/** GET /api/activities/:id: one conversation/session (owner only). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const { activities } = await collections();
  const doc = await activities.findOne({ _id: parseId((await ctx.params).id), userId: user._id });
  if (!doc) throw new HttpError(404, "This conversation doesn't exist or was deleted.");
  const { files } = await collections();
  const attached = doc.fileIds?.length
    ? await files.find({ _id: { $in: doc.fileIds }, userId: user._id }).toArray()
    : [];
  return json({ activity: toActivity(doc, attached) });
});

const Patch = z
  .object({
    title: z.string().trim().min(1, "Give it a name.").max(120),
    pinned: z.boolean(),
    /** Conversation language toggle (spec 05); "same" follows the profile. */
    replyLanguage: z.string().max(20).nullable(),
  })
  .partial()
  .strict();

/** PATCH /api/activities/:id: rename or pin (sidebar hover actions). */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const { activities } = await collections();
  const doc = await activities.findOneAndUpdate(
    { _id: parseId((await ctx.params).id), userId: user._id },
    // Renaming or pinning shouldn't reorder by recency, so updatedAt is left alone.
    // A hand rename stops auto-titling from overwriting it.
    { $set: { ...body, ...(body.title ? { titleSource: "user" as const } : {}) } },
    { returnDocument: "after" },
  );
  if (!doc) throw new HttpError(404, "This conversation doesn't exist or was deleted.");
  return json({ activity: toActivity(doc) });
});

/** DELETE /api/activities/:id */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { activities, messages, sessionEvents, videos } = await collections();
  const _id = parseId((await ctx.params).id);
  const r = await activities.deleteOne({ _id, userId: user._id });
  // Its messages (spec 05), lesson events (spec 07) and videos (spec 14) go with it.
  if (r.deletedCount) {
    const vids = await videos.find({ activityId: _id, userId: user._id }).toArray();
    await Promise.all([
      messages.deleteMany({ activityId: _id, userId: user._id }),
      sessionEvents.deleteMany({ activityId: _id, userId: user._id }),
      ...vids.map((v) => deleteVideoFiles(v)),
      videos.deleteMany({ activityId: _id, userId: user._id }),
    ]);
  }
  return json({ ok: true });
});
