import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { randomToken } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { lessonEnded } from "@/lib/shared/teach";
import { planOf } from "@/lib/teach/plan";

type Ctx = RouteContext<"/api/sessions/[id]/replay">;

/**
 * POST /api/sessions/:id/replay: create (or return) the public read-only replay link (spec 09).
 * Only once the lesson has ended; the token is 32 random bytes.
 */
export const POST = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities } = await collections();
  const a = await activities.findOne({ _id: id, userId: user._id, type: "whiteboard", session: { $exists: true } });
  if (!a?.session) throw new HttpError(404, "This session doesn't exist or was deleted.");
  if (!lessonEnded(a.session.status, planOf(a), a.session.keypoints))
    throw new HttpError(409, "You can share a replay once the lesson has ended.");
  const token = a.replayToken ?? randomToken();
  if (!a.replayToken) await activities.updateOne({ _id: id }, { $set: { replayToken: token } });
  return json({ token, url: `${env.appUrl}/replay/${token}` });
});

/** DELETE /api/sessions/:id/replay: revoke the link; it then shows "no longer available". */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities } = await collections();
  await activities.updateOne({ _id: id, userId: user._id }, { $set: { replayToken: null } });
  return json({ ok: true });
});
