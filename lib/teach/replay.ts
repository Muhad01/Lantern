import "server-only";
import { collections, type ActivityDoc } from "@/lib/server/db";
import type { ReplayData } from "@/lib/shared/teach";
import { planOf } from "./plan";

const TOKEN_RE = /^[\w-]{40,100}$/;

/** The session behind a replay link, or null when the token is unknown or revoked. */
export async function replayActivity(token: string): Promise<ActivityDoc | null> {
  if (!TOKEN_RE.test(token)) return null;
  const { activities } = await collections();
  const a = await activities.findOne({ replayToken: token });
  return a?.type === "whiteboard" ? a : null;
}

/**
 * Everything a replay viewer needs (spec 09): the played events in order. Files the tutor showed
 * become opaque refs (`f0`, `f1`…) so a viewer only ever gets those slide snippets, never the files.
 */
export async function replayData(a: ActivityDoc): Promise<ReplayData> {
  const c = await collections();
  const plan = planOf(a);
  const docs = await c.sessionEvents
    .find({ activityId: a._id, skipped: { $ne: true }, type: { $in: ["say", "user", "cmd", "quick_check"] } })
    .sort({ seq: 1 })
    .limit(5000)
    .toArray();
  const refs = new Map<string, string>();
  const events = docs.map((e) => {
    const payload = { ...e.payload };
    if (typeof payload.fileId === "string") {
      if (!refs.has(payload.fileId)) refs.set(payload.fileId, `f${refs.size}`);
      payload.fileId = refs.get(payload.fileId);
    }
    return { seq: e.seq, type: e.type, payload };
  });
  return {
    title: a.title,
    kind: a.type === "pdf" ? "pdf" : "whiteboard",
    keypoints: plan.keypoints.map((k) => ({ id: k.id, title: k.title })),
    events,
    annotationFont: a.session?.settings.annotationFont === "standard" ? "standard" : "hand",
  };
}

/** Resolves a slide ref of a replay back to the file it came from, if that slide was shown. */
export async function replaySlide(a: ActivityDoc, ref: string, page: number): Promise<string | null> {
  const c = await collections();
  const slides = await c.sessionEvents
    .find(
      { activityId: a._id, type: "cmd", skipped: { $ne: true }, "payload.cmd": "insert_slide" },
      { projection: { payload: 1 } },
    )
    .sort({ seq: 1 })
    .toArray();
  const order: string[] = [];
  const shown = new Set<string>();
  for (const s of slides) {
    const fid = String(s.payload.fileId ?? "");
    if (!order.includes(fid)) order.push(fid);
    shown.add(`${fid}:${s.payload.page}`);
  }
  // Refs are numbered in first-shown order, the same as replayData (which only adds say/user events between).
  const fid = order[Number(ref.slice(1))];
  return fid && /^f\d+$/.test(ref) && shown.has(`${fid}:${page}`) ? fid : null;
}
