import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { toMe } from "@/lib/server/profile";
import { env } from "@/lib/server/env";

const GRACE_DAYS = 7;

/**
 * POST /api/account/delete { confirm: "delete" }: schedules deletion after a 7-day grace period
 * (spec 03). Signing in during that week and pressing "Keep my account" cancels it.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { confirm } = await readJson(req, z.object({ confirm: z.string() }));
  if (confirm.trim().toLowerCase() !== "delete") throw new HttpError(400, 'Type "delete" to confirm.');
  if (env.authDisabled) throw new HttpError(400, "There's no account to delete in single-user mode.");
  const when = new Date(Date.now() + GRACE_DAYS * 24 * 60 * 60 * 1000);
  const { users } = await collections();
  const updated = await users.findOneAndUpdate(
    { _id: user._id },
    { $set: { deletionScheduledAt: when } },
    { returnDocument: "after" },
  );
  return json(await toMe(updated ?? user));
});

/** DELETE /api/account/delete: cancels a scheduled deletion. */
export const DELETE = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { users } = await collections();
  const updated = await users.findOneAndUpdate(
    { _id: user._id },
    { $set: { deletionScheduledAt: null } },
    { returnDocument: "after" },
  );
  return json(await toMe(updated ?? user));
});
