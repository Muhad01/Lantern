import "server-only";
import { ObjectId } from "mongodb";
import webpush from "web-push";
import { collections, type NotificationDoc, type UserDoc } from "@/lib/server/db";
import { sendReminderEmail } from "@/lib/server/email";
import { env } from "@/lib/server/env";
import { inQuietHours, proactivePrefs, zonedParts, type NotifyType } from "@/lib/shared/feed";

let vapidSet = false;
export function pushConfigured(): boolean {
  if (!env.vapidPublicKey || !env.vapidPrivateKey) return false;
  if (!vapidSet) {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    vapidSet = true;
  }
  return true;
}

/** Sends one push to every browser the user subscribed; drops subscriptions the push service rejects. */
export async function sendPush(userId: ObjectId, payload: { title: string; body: string | null; href: string | null; tag?: string }) {
  if (!pushConfigured()) return 0;
  const { pushSubscriptions } = await collections();
  const subs = await pushSubscriptions.find({ userId }).toArray();
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 6 * 3600 });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await pushSubscriptions.deleteOne({ _id: s._id });
      else console.warn("[push] send failed", status ?? err);
    }
  }
  return sent;
}

const tzOf = (user: UserDoc) => user.timeZone || "UTC";

export function isQuiet(user: UserDoc, at = new Date()): boolean {
  const p = proactivePrefs(user.proactive);
  return inQuietHours(p.quietStart, p.quietEnd, zonedParts(tzOf(user), at).minutes);
}

/**
 * Spec 12 reminders: every reminder goes to the in-app inbox; web push and email follow the
 * user's settings and wait until quiet hours are over.
 */
export async function notify(
  user: UserDoc,
  n: { type: NotifyType; kind: NotificationDoc["kind"]; title: string; body: string | null; href: string | null },
) {
  const p = proactivePrefs(user.proactive);
  const wanted = p.enabled && p.types[n.type];
  const doc: NotificationDoc = {
    _id: new ObjectId(),
    userId: user._id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    href: n.href,
    createdAt: new Date(),
    readAt: null,
    pending: wanted && (p.push || p.email) ? { push: p.push, email: p.email } : null,
  };
  const { notifications } = await collections();
  await notifications.insertOne(doc);
  if (doc.pending) await deliverPending(user);
}

/** Sends held-back pushes/emails (outside quiet hours). Anything older than a day is dropped. */
export async function deliverPending(user: UserDoc, at = new Date()) {
  const { notifications } = await collections();
  const stale = new Date(at.getTime() - 86_400_000);
  await notifications.updateMany({ userId: user._id, pending: { $ne: null }, createdAt: { $lt: stale } }, { $set: { pending: null } });
  if (isQuiet(user, at)) return 0;
  const due = await notifications
    .find({ userId: user._id, pending: { $ne: null }, readAt: null })
    .sort({ createdAt: 1 })
    .limit(10)
    .toArray();
  for (const n of due) {
    // Claim it first so two runs never send the same reminder twice.
    const claimed = await notifications.updateOne({ _id: n._id, pending: { $ne: null } }, { $set: { pending: null } });
    if (!claimed.modifiedCount) continue;
    if (n.pending?.push) await sendPush(user._id, { title: n.title, body: n.body, href: n.href, tag: n._id.toHexString() });
    if (n.pending?.email) await sendReminderEmail(user.email, n.title, n.body, n.href).catch((err) => console.warn("[email] reminder failed", err));
  }
  return due.length;
}
