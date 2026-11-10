import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { randomToken } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";

/** POST /api/conversations/:id/share: create (or return) the public read-only link (spec 05). */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/share">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities } = await collections();
  const activity = await activities.findOne({ _id: id, userId: user._id });
  if (!activity) throw new HttpError(404, "Not found.");
  const token = activity.shareToken ?? randomToken();
  if (!activity.shareToken) await activities.updateOne({ _id: id }, { $set: { shareToken: token } });
  return json({ token, url: `${env.appUrl}/share/${token}` });
});

/** DELETE /api/conversations/:id/share: revoke the public link. */
export const DELETE = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/share">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { activities } = await collections();
  await activities.updateOne({ _id: id, userId: user._id }, { $set: { shareToken: null } });
  return json({ ok: true });
});
