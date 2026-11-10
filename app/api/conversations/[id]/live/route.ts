import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, HttpError, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { getRun } from "@/lib/server/conversations";
import { streamRun } from "@/lib/server/chat-turn";

/** GET /api/conversations/:id/live: re-attach to a reply that's still being written (after a reload). */
export const GET = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/live">) => {
  await connection();
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities } = await collections();
  if (!(await activities.findOne({ _id: id, userId: user._id }, { projection: { _id: 1 } }))) {
    throw new HttpError(404, "Not found.");
  }
  const live = getRun(id);
  if (!live) return new Response(null, { status: 204 });
  return streamRun(live);
});
