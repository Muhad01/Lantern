import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId, toActivity } from "@/lib/server/activities";
import { getRun, markInterrupted, toChatMessage } from "@/lib/server/conversations";

/** GET /api/conversations/:id: the conversation and its messages (with persisted step timelines). */
export const GET = handler(async (req, ctx: RouteContext<"/api/conversations/[id]">) => {
  await connection();
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities, messages, files } = await collections();
  const activity = await activities.findOne({ _id: id, userId: user._id });
  if (!activity) throw new HttpError(404, "This conversation doesn't exist or was deleted.");
  const attached = activity.fileIds?.length
    ? await files.find({ _id: { $in: activity.fileIds }, userId: user._id }).toArray()
    : [];

  let docs = await messages.find({ activityId: id }).sort({ createdAt: 1 }).toArray();
  const live = getRun(id);
  // A reply stuck "streaming" with no live run was cut off by a server restart.
  docs = await Promise.all(
    docs.map((d) => (d.status === "streaming" && (!live || !live.id.equals(d._id)) ? markInterrupted(d) : d)),
  );
  return json({
    activity: {
      ...toActivity(activity, attached),
      replyLanguage: activity.replyLanguage ?? null,
      shared: Boolean(activity.shareToken),
      shareToken: activity.shareToken ?? null,
      parentId: activity.parentActivityId?.toHexString() ?? null,
    },
    messages: docs.map(toChatMessage),
    streaming: Boolean(live),
  });
});
