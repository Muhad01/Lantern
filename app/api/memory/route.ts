import { connection } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, readJson, requireUser } from "@/lib/server/http";
import { getPersona, MAX_MEMORIES, savePersona, toMemoryItem } from "@/lib/memory";
import { normalizePersona, type MemoryView } from "@/lib/shared/memory";

/** GET /api/memory: the learner persona, remembered facts and the pause switch (Settings › Memory). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { memories } = await collections();
  const [{ persona, updatedAt }, docs] = await Promise.all([
    getPersona(user),
    memories.find({ userId: user._id }).sort({ createdAt: -1 }).limit(MAX_MEMORIES).toArray(),
  ]);
  const view: MemoryView = {
    persona,
    personaUpdatedAt: updatedAt?.toISOString() ?? null,
    items: docs.map(toMemoryItem),
    paused: Boolean(user.memoryPaused),
    count: docs.length,
  };
  return json(view);
});

const Patch = z
  .object({
    paused: z.boolean(),
    /** The whole edited persona (it's validated and trimmed on save). */
    persona: z.record(z.string(), z.unknown()),
  })
  .partial()
  .strict();

/** PATCH /api/memory: pause/resume memory, or save the hand-edited persona. */
export const PATCH = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const { users } = await collections();
  if (body.paused !== undefined) await users.updateOne({ _id: user._id }, { $set: { memoryPaused: body.paused } });
  const persona = body.persona ? await savePersona(user, normalizePersona(body.persona)) : undefined;
  return json({ ok: true, persona });
});

/** DELETE /api/memory: "Clear all": every remembered fact and the persona. */
export const DELETE = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { memories, learnerProfiles } = await collections();
  const { deletedCount } = await memories.deleteMany({ userId: user._id });
  await learnerProfiles.deleteOne({ _id: user._id });
  return json({ deleted: deletedCount });
});
