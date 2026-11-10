import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId } from "@/lib/server/activities";
import { getRun } from "@/lib/server/conversations";
import { startTurn, streamRun } from "@/lib/server/chat-turn";

/** POST /api/conversations/:id/regenerate: replaces the last reply (also "Retry step"). */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/regenerate">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`chat:${user._id.toHexString()}`, 30, 60, "That's a lot of messages. Give Lumi a minute.");
  const id = parseId((await ctx.params).id);
  const { activities, messages } = await collections();
  const activity = await activities.findOne({ _id: id, userId: user._id });
  if (!activity) throw new HttpError(404, "This conversation doesn't exist or was deleted.");
  if (getRun(id)) throw new HttpError(409, "Lumi is still answering.");

  const last = await messages.find({ activityId: id }).sort({ createdAt: -1 }).limit(1).next();
  if (!last) throw new HttpError(400, "Nothing to regenerate yet.");
  if (last.role === "assistant") await messages.deleteOne({ _id: last._id });
  const prevUser = await messages
    .find({ activityId: id, role: "user" })
    .sort({ createdAt: -1 })
    .limit(1)
    .next();
  if (!prevUser) throw new HttpError(400, "Nothing to regenerate yet.");

  const mode =
    (prevUser.meta?.mode as "fast" | "normal" | "deep" | null) ?? activity.mode ?? user.chatMode ?? "normal";
  return streamRun(await startTurn(user, activity, mode));
});
