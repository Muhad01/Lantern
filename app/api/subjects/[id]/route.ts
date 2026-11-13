import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";

type Ctx = RouteContext<"/api/subjects/[id]">;

/** PATCH /api/subjects/:id { name }: rename. */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const { name } = await readJson(req, z.object({ name: z.string().trim().min(1).max(60) }));
  const { subjects } = await collections();
  let matched = 0;
  try {
    matched = (
      await subjects.updateOne({ _id: parseId((await ctx.params).id), userId: user._id }, { $set: { name } })
    ).matchedCount;
  } catch {
    throw new HttpError(409, "You already have a subject with that name.");
  }
  if (!matched) throw new HttpError(404, "Subject not found.");
  return json({ ok: true });
});

/** DELETE /api/subjects/:id: removes the subject; its files stay, unfiled. */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { subjects, files, chunks } = await collections();
  await subjects.deleteOne({ _id: id, userId: user._id });
  await files.updateMany({ userId: user._id, subjectId: id }, { $set: { subjectId: null } });
  await chunks.updateMany({ userId: user._id, subjectId: id }, { $set: { subjectId: null } });
  return json({ ok: true });
});
