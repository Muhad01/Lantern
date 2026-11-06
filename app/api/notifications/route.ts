import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";
import { toInboxItem } from "@/lib/server/activities";

/** GET /api/notifications: the inbox behind the header bell (latest 50). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { notifications } = await collections();
  const docs = await notifications.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).toArray();
  const unread = await notifications.countDocuments({ userId: user._id, readAt: null });
  return json({ items: docs.map(toInboxItem), unread });
});
