import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { getRun } from "@/lib/server/conversations";

/** POST /api/conversations/:id/stop: Stop button; running steps are marked Cancelled. */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/stop">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const live = getRun(id);
  if (live && live.userId.equals(user._id)) live.controller.abort();
  // Also clear any clarifying question that's waiting, so the composer unlocks.
  const { messages } = await collections();
  await messages.updateMany(
    { activityId: id, userId: user._id, status: "waiting" },
    { $set: { status: "done" } },
  );
  return json({ ok: true });
});
