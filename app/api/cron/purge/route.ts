import { connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { collections } from "@/lib/server/db";
import { json } from "@/lib/server/http";
import { purgeUser } from "@/lib/server/export";

/**
 * GET /api/cron/purge: deletes accounts whose 7-day grace period has ended. Call it daily from
 * any scheduler (Vercel Cron, GitHub Actions, cron + curl) with `Authorization: Bearer $CRON_SECRET`.
 * Accounts are also purged the next time anyone tries to use them.
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (
    !secret ||
    given.length !== secret.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(secret))
  ) {
    return json({ error: "Unauthorized" }, 401);
  }
  const { users } = await collections();
  const due = await users
    .find({ deletionScheduledAt: { $lte: new Date() } }, { projection: { _id: 1 } })
    .toArray();
  for (const u of due) await purgeUser(u._id);
  return json({ purged: due.length });
}
