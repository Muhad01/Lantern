import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { pushConfigured } from "@/lib/feed/notify";

/** GET /api/push: the VAPID public key (null when the server has no keys) and this user's device count. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { pushSubscriptions } = await collections();
  return json({
    publicKey: pushConfigured() ? env.vapidPublicKey : null,
    devices: await pushSubscriptions.countDocuments({ userId: user._id }),
  });
});

const Sub = z.object({
  endpoint: z.url().max(2000).refine((u) => u.startsWith("https://"), "Push endpoints must use https."),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** POST /api/push: save this browser's push subscription (Web Push API). */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const sub = await readJson(req, Sub);
  const { pushSubscriptions } = await collections();
  await pushSubscriptions.updateOne(
    { endpoint: sub.endpoint },
    { $set: { userId: user._id, keys: sub.keys }, $setOnInsert: { _id: new ObjectId(), createdAt: new Date() } },
    { upsert: true },
  );
  return json({ ok: true });
});

/** DELETE /api/push {endpoint}: forget this browser. */
export const DELETE = handler(async (req) => {
  const user = await requireUser(req);
  const { endpoint } = await readJson(req, z.object({ endpoint: z.string().max(2000) }));
  const { pushSubscriptions } = await collections();
  await pushSubscriptions.deleteOne({ endpoint, userId: user._id });
  return json({ ok: true });
});
