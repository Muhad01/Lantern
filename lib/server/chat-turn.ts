import "server-only";
import { ObjectId } from "mongodb";
import { collections, type ActivityDoc, type UserDoc } from "./db";
import { getRun, LiveMessage, registerRun, sseResponse, unregisterRun } from "./conversations";
import { HttpError } from "./http";
import { autoTitle, runAgent } from "@/lib/ai/agent";
import type { Mode } from "@/lib/ai/router";
import { messageText } from "@/lib/shared/chat";

/**
 * Starts the assistant's reply for the conversation's latest user message. The run is detached
 * from the HTTP request (it finishes even if the tab closes) and streamed to whoever is attached.
 */
export async function startTurn(user: UserDoc, activity: ActivityDoc, mode: Mode): Promise<LiveMessage> {
  if (getRun(activity._id))
    throw new HttpError(409, "Lumi is still answering. Stop it first or wait a moment.");
  const { messages, activities } = await collections();
  const now = new Date();
  const live = new LiveMessage(new ObjectId(), activity._id, user._id, now);
  await messages.insertOne({
    _id: live.id,
    activityId: activity._id,
    userId: user._id,
    role: "assistant",
    parts: [],
    status: "streaming",
    model: null,
    createdAt: now,
    updatedAt: now,
  });
  await activities.updateOne({ _id: activity._id }, { $set: { updatedAt: now } });
  registerRun(live);

  void (async () => {
    try {
      await runAgent({ user, activity, live, mode });
      await maybeTitle(user, activity, live);
    } catch (err) {
      console.error("[agent] turn failed", err);
      if (live.status === "streaming") {
        live.add({
          type: "error",
          kind: "other",
          message: "Something went wrong while answering. Try regenerating.",
        });
        await live.finish("error");
      }
    } finally {
      unregisterRun(live);
    }
  })();
  return live;
}

/** After the first exchange, the fast model names the conversation (unless the user renamed it). */
async function maybeTitle(user: UserDoc, activity: ActivityDoc, live: LiveMessage) {
  if (activity.titleSource === "user" || live.status !== "done") return;
  const { messages, activities } = await collections();
  const all = await messages.find({ activityId: activity._id }).sort({ createdAt: 1 }).limit(3).toArray();
  if (all.filter((m) => m.role === "assistant").length !== 1) return;
  const firstUser = all.find((m) => m.role === "user");
  const answer = messageText({ parts: live.parts });
  if (!firstUser || !answer) return;
  try {
    const title = await autoTitle(user, activity, messageText(firstUser) || activity.title, answer);
    if (!title) return;
    await activities.updateOne(
      { _id: activity._id, titleSource: { $ne: "user" } },
      { $set: { title, titleSource: "auto" } },
    );
    live.emit({ type: "title", title });
  } catch (err) {
    console.warn("[agent] auto-title failed", err instanceof Error ? err.message : err);
  }
}

/** SSE stream of a live reply. */
export function streamRun(live: LiveMessage) {
  return sseResponse((send) => live.subscribe(send));
}
