import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { editMemory } from "@/lib/memory";

type Ctx = RouteContext<"/api/memory/[id]">;

/** PATCH /api/memory/:id {content}: edit a remembered fact (re-embedded). */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const { content } = await readJson(req, z.object({ content: z.string().trim().min(1, "A memory can't be empty.").max(300) }));
  const item = await editMemory(user, parseId((await ctx.params).id), content);
  if (!item) throw new HttpError(404, "That memory was already deleted.");
  return json({ item });
});

/** DELETE /api/memory/:id */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { memories } = await collections();
  await memories.deleteOne({ _id: parseId((await ctx.params).id), userId: user._id });
  return json({ ok: true });
});
