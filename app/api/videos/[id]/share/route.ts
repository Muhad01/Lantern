import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { randomToken } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { ownedVideo } from "@/lib/video/view";

type Ctx = RouteContext<"/api/videos/[id]/share">;

/** POST /api/videos/:id/share: create (or return) the public link, same rules as replays (spec 09). */
export const POST = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const v = await ownedVideo(user, parseId((await ctx.params).id));
  if (v.stage !== "ready" || !v.fileId) throw new HttpError(409, "You can share the video once it's ready.");
  const token = v.shareToken ?? randomToken();
  if (!v.shareToken) await (await collections()).videos.updateOne({ _id: v._id }, { $set: { shareToken: token } });
  return json({ token, url: `${env.appUrl}/video/${token}` });
});

/** DELETE /api/videos/:id/share: revoke the link; it then shows "no longer available". */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await (await collections()).videos.updateOne(
    { _id: parseId((await ctx.params).id), userId: user._id },
    { $set: { shareToken: null } },
  );
  return json({ ok: true });
});
