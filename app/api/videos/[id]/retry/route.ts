import { after } from "next/server";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { runVideo } from "@/lib/video/pipeline";
import { assertIdle, ownedVideo, toVideoView } from "@/lib/video/view";

/** POST /api/videos/:id/retry: continue a failed or interrupted video from where it stopped. */
export const POST = handler(async (req, ctx: RouteContext<"/api/videos/[id]/retry">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const v = await ownedVideo(user, parseId((await ctx.params).id));
  assertIdle(v);
  await (await collections()).videos.updateOne({ _id: v._id }, { $set: { error: null, updatedAt: new Date() } });
  after(() => runVideo(user, v._id));
  // The stage the pipeline resumes at, so the card shows the right step straight away.
  const stage = !v.scenes.length
    ? "script"
    : v.scenes.some((s) => !s.audioId)
      ? "voice"
      : v.scenes.some((s) => s.status === "pending")
        ? "animating"
        : "rendering";
  return json({ video: toVideoView({ ...v, error: null, stage }) });
});
