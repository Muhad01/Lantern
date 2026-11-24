import { connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { collections } from "@/lib/server/db";
import { json } from "@/lib/server/http";
import { runFeedJobs } from "@/lib/feed/jobs";

/**
 * GET /api/cron/feed: the proactive jobs of spec 12 for every user with proactive features on.
 * Call it hourly with `Authorization: Bearer $CRON_SECRET`; each user's feed is built at 05:00
 * their time, Canvas syncs every 6 h, reminders go out outside quiet hours.
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return json({ error: "Unauthorized" }, 401);
  }
  const { users } = await collections();
  const cursor = users.find({ "proactive.enabled": { $ne: false }, deletionScheduledAt: null });
  let ran = 0;
  let failed = 0;
  for await (const user of cursor) {
    try {
      await runFeedJobs(user);
      ran++;
    } catch (err) {
      failed++;
      console.warn("[cron/feed] user failed", user._id.toHexString(), err);
    }
  }
  return json({ ran, failed });
}
