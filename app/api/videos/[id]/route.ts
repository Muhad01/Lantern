import { after } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { VOICE_PERSONA_IDS } from "@/lib/shared/settings";
import { deleteVideoFiles, runVideo } from "@/lib/video/pipeline";
import { assertIdle, ownedVideo, toVideoView } from "@/lib/video/view";

type Ctx = RouteContext<"/api/videos/[id]">;

/** GET /api/videos/:id: the video and its pipeline progress (the chat card polls this). */
export const GET = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const v = await ownedVideo(user, parseId((await ctx.params).id));
  return json({ video: toVideoView(v) });
});

/**
 * PATCH /api/videos/:id {persona}: change the voice. Narration is re-recorded and the video
 * re-assembled; the animations are kept (each is held or trimmed to the new narration).
 */
export const PATCH = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { persona } = await readJson(req, z.object({ persona: z.enum(VOICE_PERSONA_IDS) }));
  const v = await ownedVideo(user, parseId((await ctx.params).id));
  assertIdle(v);
  const { videos, videoFiles } = await collections();
  await Promise.all(v.scenes.map((s) => (s.audioId ? videoFiles.delete(s.audioId).catch(() => {}) : null)));
  const scenes = v.scenes.map((s) => ({ ...s, audioId: null }));
  await videos.updateOne({ _id: v._id }, { $set: { persona, scenes, stage: "voice", error: null, updatedAt: new Date() } });
  after(() => runVideo(user, v._id));
  return json({ video: toVideoView({ ...v, persona, scenes, stage: "voice", error: null }) });
});

/** DELETE /api/videos/:id: the video, its files and its public link. */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const v = await ownedVideo(user, parseId((await ctx.params).id));
  assertIdle(v);
  await deleteVideoFiles(v);
  await (await collections()).videos.deleteOne({ _id: v._id });
  return json({ ok: true });
});
