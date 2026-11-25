import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { pushConfigured, sendPush } from "@/lib/feed/notify";

/** POST /api/push/test: send a test notification to every browser this user enabled. */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  if (!pushConfigured()) throw new HttpError(400, "Push isn't set up on this server (VAPID keys missing).");
  await rateLimit(`push-test:${user._id.toHexString()}`, 5, 60);
  const sent = await sendPush(user._id, { title: "Lantern", body: "Push notifications work. Reminders will show up like this.", href: "/feed" });
  if (!sent) throw new HttpError(400, "No browser is subscribed yet. Turn on push notifications first.");
  return json({ sent });
});
