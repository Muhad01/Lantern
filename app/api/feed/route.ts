import { after, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { collections, type UserDoc } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { buildFeed, writeBriefing } from "@/lib/feed/build";
import { runFeedJobs } from "@/lib/feed/jobs";
import { feedView } from "@/lib/feed/view";
import { validTimeZone, zonedParts } from "@/lib/shared/feed";

/** Saves the browser's time zone (the feed is built at 05:00 local time). */
async function withTimeZone(req: NextRequest, user: UserDoc, tz?: string | null): Promise<UserDoc> {
  const given = tz ?? req.nextUrl.searchParams.get("tz");
  if (!given || given === user.timeZone || given.length > 64 || !validTimeZone(given)) return user;
  const { users } = await collections();
  await users.updateOne({ _id: user._id }, { $set: { timeZone: given } });
  return { ...user, timeZone: given };
}

/**
 * GET /api/feed?tz=Area/City: today's Learning Feed. Built on first open of the day if the
 * scheduled job hasn't run yet; the other proactive jobs then run in the background.
 */
export const GET = handler(async (req) => {
  await connection();
  const user = await withTimeZone(req, await requireUser(req));
  const date = zonedParts(user.timeZone || "UTC").date;
  const { feedDays } = await collections();
  if (!(await feedDays.findOne({ userId: user._id, date }))) await buildFeed(user);
  after(() => runFeedJobs(user).catch((err) => console.warn("[feed] background jobs failed", err)));
  return json(await feedView(user, date));
});

/** POST /api/feed: rebuild today's feed now (Refresh), with a fresh briefing. */
export const POST = handler(async (req) => {
  const body = await readJson(req, z.object({ tz: z.string().max(64).optional() }));
  const user = await withTimeZone(req, await requireUser(req), body.tz);
  await rateLimit(`feed-refresh:${user._id.toHexString()}`, 10, 3600, "That's a lot of refreshes. Try again later.");
  const day = await buildFeed(user);
  if (user.proactive?.enabled !== false) await writeBriefing(user, day.date);
  after(() => runFeedJobs(user).catch((err) => console.warn("[feed] background jobs failed", err)));
  return json(await feedView(user, day.date));
});
