import "server-only";
import { ObjectId } from "mongodb";
import { collections, type UserDoc } from "@/lib/server/db";
import { estimateCost } from "./pricing";

export type UsageInput = {
  user: UserDoc;
  provider: string;
  model: string;
  task: string;
  slot?: string | null;
  activityId?: ObjectId | null;
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  freeTier?: boolean;
};

/** Logs one LLM/TTS/STT call (spec 03 `usage_events`). Never throws: metering must not break a lesson. */
export async function recordUsage(u: UsageInput) {
  const inputTokens = Math.max(0, Math.round(u.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(u.outputTokens ?? 0));
  try {
    const { usage } = await collections();
    await usage.insertOne({
      _id: new ObjectId(),
      userId: u.user._id,
      provider: u.provider,
      model: u.model,
      task: u.task,
      slot: u.slot ?? null,
      activityId: u.activityId ?? null,
      inputTokens,
      outputTokens,
      audioSeconds: Math.max(0, u.audioSeconds ?? 0),
      estCostUsd: estimateCost(u.provider, u.model, inputTokens, outputTokens, u.freeTier),
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[usage] failed to record", err);
  }
}

/** Sum of estimated spend since local midnight (UTC offset supplied by the browser). */
export async function spendSince(user: UserDoc, since: Date): Promise<number> {
  const { usage } = await collections();
  const [row] = await usage
    .aggregate<{
      total: number;
    }>([
      { $match: { userId: user._id, createdAt: { $gte: since } } },
      { $group: { _id: null, total: { $sum: { $ifNull: ["$estCostUsd", 0] } } } },
    ])
    .toArray();
  return row?.total ?? 0;
}
