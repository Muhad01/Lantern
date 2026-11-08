import { connection } from "next/server";
import { handler, json, requireUser } from "@/lib/server/http";
import { collections } from "@/lib/server/db";
import { PRICES_AS_OF } from "@/lib/ai/pricing";

const DAY = 24 * 60 * 60 * 1000;

/**
 * GET /api/usage?tz=<minutes>: Settings › Usage (spec 03). Today / 7 days / 30 days, cost by task
 * and by model, plus today's spend against the soft budget. `tz` is the browser's
 * getTimezoneOffset() so "today" starts at the user's midnight.
 */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const tz = Math.max(-840, Math.min(840, Number(req.nextUrl.searchParams.get("tz")) || 0));
  const now = new Date();
  const local = new Date(now.getTime() - tz * 60_000);
  const midnight = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + tz * 60_000,
  );
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since7 = new Date(now.getTime() - 7 * DAY);

  const { usage } = await collections();
  const totals = (since: Date) => ({
    $group: {
      _id: null,
      calls: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, 1, 0] } },
      inputTokens: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, "$inputTokens", 0] } },
      outputTokens: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, "$outputTokens", 0] } },
      audioSeconds: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, "$audioSeconds", 0] } },
      cost: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, { $ifNull: ["$estCostUsd", 0] }, 0] } },
      unpriced: {
        $sum: { $cond: [{ $and: [{ $gte: ["$createdAt", since] }, { $eq: ["$estCostUsd", null] }] }, 1, 0] },
      },
    },
  });
  const match = { $match: { userId: user._id, createdAt: { $gte: since30 } } };
  const [periods, byTask, byModel, recent] = await Promise.all([
    usage
      .aggregate([
        match,
        {
          $facet: {
            today: [totals(midnight)],
            week: [totals(since7)],
            month: [totals(since30)],
          },
        },
      ])
      .toArray(),
    usage
      .aggregate([
        match,
        {
          $group: {
            _id: "$task",
            calls: { $sum: 1 },
            cost: { $sum: { $ifNull: ["$estCostUsd", 0] } },
            tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } },
          },
        },
        { $sort: { cost: -1, calls: -1 } },
      ])
      .toArray(),
    usage
      .aggregate([
        match,
        {
          $group: {
            _id: { provider: "$provider", model: "$model" },
            calls: { $sum: 1 },
            cost: { $sum: { $ifNull: ["$estCostUsd", 0] } },
            tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } },
            unpriced: { $sum: { $cond: [{ $eq: ["$estCostUsd", null] }, 1, 0] } },
          },
        },
        { $sort: { cost: -1, calls: -1 } },
      ])
      .toArray(),
    usage.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);

  const empty = { calls: 0, inputTokens: 0, outputTokens: 0, audioSeconds: 0, cost: 0, unpriced: 0 };
  const facet = periods[0] as Record<"today" | "week" | "month", (typeof empty & { _id: null })[]>;
  const pick = (k: "today" | "week" | "month") => {
    const { _id, ...rest } = facet?.[k]?.[0] ?? { _id: null, ...empty };
    void _id;
    return rest;
  };
  return json({
    today: pick("today"),
    week: pick("week"),
    month: pick("month"),
    byTask: byTask.map((r) => ({ task: r._id as string, calls: r.calls, cost: r.cost, tokens: r.tokens })),
    byModel: byModel.map((r) => ({
      provider: (r._id as { provider: string }).provider,
      model: (r._id as { model: string }).model,
      calls: r.calls,
      cost: r.cost,
      tokens: r.tokens,
      unpriced: r.unpriced > 0,
    })),
    recent: recent.map((e) => ({
      at: e.createdAt.toISOString(),
      provider: e.provider,
      model: e.model,
      task: e.task,
      tokens: e.inputTokens + e.outputTokens,
      audioSeconds: e.audioSeconds,
      cost: e.estCostUsd,
    })),
    budget: user.dailyBudgetUsd ?? null,
    pricesAsOf: PRICES_AS_OF,
  });
});
