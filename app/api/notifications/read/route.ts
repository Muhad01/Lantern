import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";

const Body = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string()).min(1).max(100) }),
]);

/** POST /api/notifications/read: mark some ({ ids }) or everything ({ all: true }) as read. */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  const { notifications } = await collections();
  const filter =
    "all" in body
      ? { userId: user._id, readAt: null }
      : { userId: user._id, readAt: null, _id: { $in: body.ids.map(parseId) } };
  await notifications.updateMany(filter, { $set: { readAt: new Date() } });
  return json({ ok: true });
});
