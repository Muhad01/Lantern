import "server-only";
import { collections, type ActivityDoc, type UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import type { SessionEvent, TutorSession } from "@/lib/shared/teach";
import { DEFAULT_SESSION_SETTINGS } from "@/lib/shared/teach";
import { ensurePlan, initialState, planOf } from "./plan";

/** Loads a session for its owner, filling in the plan the first time (spec 07). */
export async function loadSession(user: UserDoc, a: ActivityDoc): Promise<TutorSession> {
  if (a.type !== "pdf" && a.type !== "whiteboard") throw new HttpError(404, "That isn't a lesson session.");
  const full = await ensurePlan(user, a);
  const c = await collections();
  const plan = planOf(full);
  const state = full.session ?? initialState(plan, full.type);
  const file = full.plan?.fileId ? await c.files.findOne({ _id: full.plan.fileId, userId: user._id }) : null;
  const events = await c.sessionEvents.find({ activityId: full._id }).sort({ seq: 1 }).limit(5000).toArray();
  return {
    id: full._id.toHexString(),
    kind: full.type as "pdf" | "whiteboard",
    title: full.title,
    plan,
    status: state.status,
    cursor: state.cursor,
    keypoints: state.keypoints,
    settings: { ...DEFAULT_SESSION_SETTINGS, ...state.settings },
    file: file
      ? { id: file._id.toHexString(), name: file.name, pageCount: file.pageCount ?? 0, status: file.status }
      : null,
    conversationId: full.parentActivityId?.toHexString() ?? null,
    courseId: full.courseId?.toHexString() ?? null,
    events: events.map(
      (e): SessionEvent => ({
        seq: e.seq,
        turn: e.turn,
        type: e.type,
        // The quick-check answer stays on the server.
        payload: stripAnswer(e.payload) as SessionEvent["payload"],
        skipped: e.skipped || undefined,
        at: e.createdAt.toISOString(),
      }),
    ),
    pendingCheck: state.pendingCheck
      ? { question: state.pendingCheck.question, options: state.pendingCheck.options }
      : null,
    replayToken: full.replayToken ?? null,
  };
}

function stripAnswer(p: Record<string, unknown>) {
  if (!("answerIndex" in p)) return p;
  const { answerIndex: _drop, ...rest } = p;
  void _drop;
  return rest;
}
