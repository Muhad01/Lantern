import { after } from "next/server";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { runVideo } from "@/lib/video/pipeline";
import { assertIdle, ownedVideo, toVideoView } from "@/lib/video/view";

/** POST /api/videos/:id/scenes/:n: regenerate scene n's animation (1-based), then re-assemble. */
export const POST = handler(async (req, ctx: RouteContext<"/api/videos/[id]/scenes/[n]">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { id, n } = await ctx.params;
  const v = await ownedVideo(user, parseId(id));
  assertIdle(v);
  const i = Number(n) - 1;
  if (!Number.isInteger(i) || i < 0 || i >= v.scenes.length) throw new HttpError(404, "That scene doesn't exist.");
  // The old clip is replaced when the new one is saved; the scene keeps its narration.
  const scenes = v.scenes.map((s, k) => (k === i ? { ...s, status: "pending" as const, code: null, error: null } : s));
  const progress = { done: scenes.filter((s) => s.status !== "pending").length, total: scenes.length };
  await (await collections()).videos.updateOne(
    { _id: v._id },
    { $set: { scenes, progress, stage: "animating", error: null, updatedAt: new Date() } },
  );
  after(() => runVideo(user, v._id));
  return json({ video: toVideoView({ ...v, scenes, progress, stage: "animating", error: null }) });
});
