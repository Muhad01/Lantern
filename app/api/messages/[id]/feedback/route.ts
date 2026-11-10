import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";

const Body = z.object({
  rating: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  reason: z.string().trim().max(1000).nullable().default(null),
});

/** POST /api/messages/:id/feedback: 👍 / 👎 with an optional reason (0 clears it). Stored for prompt tuning. */
export const POST = handler(async (req, ctx: RouteContext<"/api/messages/[id]/feedback">) => {
  const user = await requireUser(req);
  const { rating, reason } = await readJson(req, Body);
  const { messages } = await collections();
  const r = await messages.updateOne(
    { _id: parseId((await ctx.params).id), userId: user._id, role: "assistant" },
    { $set: { feedback: rating === 0 ? null : { rating, reason, at: new Date() } } },
  );
  if (!r.matchedCount) throw new HttpError(404, "Message not found.");
  return json({ ok: true });
});
