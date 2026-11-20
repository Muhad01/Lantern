import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { ownedMaterial, parseObjectId } from "@/lib/study/common";

const Body = z
  .object({
    status: z.enum(["todo", "done"]),
    /** The session/chat started from this item. */
    linkedSessionId: z.string().length(24).nullable(),
  })
  .partial();

/** PATCH /api/materials/:id/items/:itemId: tick a plan item off, or link the session it started. */
export const PATCH = handler(async (req, ctx: RouteContext<"/api/materials/[id]/items/[itemId]">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  const { id, itemId } = await ctx.params;
  const plan = await ownedMaterial(user, id, "plan");
  const set: Record<string, unknown> = {};
  if (body.status) set.status = body.status;
  if (body.linkedSessionId !== undefined)
    set.linkedSessionId = body.linkedSessionId ? parseObjectId(body.linkedSessionId) : null;
  const { planItems, materials } = await collections();
  const r = await planItems.updateOne({ _id: parseObjectId(itemId), planId: plan._id }, { $set: set });
  if (!r.matchedCount) throw new HttpError(404, "That plan item no longer exists.");
  await materials.updateOne({ _id: plan._id }, { $set: { updatedAt: new Date() } });
  return json({ ok: true });
});
