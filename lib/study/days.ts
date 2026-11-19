import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";

/**
 * Logs study activity for the "This week" strip (spec 11 `study_days`): a finished course
 * lesson, a started tutor session, a submitted quiz… Never fails the caller.
 */
export async function recordStudy(userId: ObjectId, opts: { minutes?: number; sessions?: number; date?: string } = {}) {
  try {
    const { studyDays } = await collections();
    const date = opts.date ?? new Date().toISOString().slice(0, 10);
    await studyDays.updateOne(
      { userId, date },
      { $inc: { minutes: Math.max(0, Math.round(opts.minutes ?? 0)), sessions: opts.sessions ?? 1 }, $setOnInsert: { _id: new ObjectId() } },
      { upsert: true },
    );
  } catch (err) {
    console.warn("[study] couldn't record a study day", err);
  }
}
