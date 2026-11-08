import { z } from "zod";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { ProviderCallError, runText } from "@/lib/ai/generate";
import { NoProviderError } from "@/lib/ai/router";

const Body = z.object({
  slot: z.enum(["main", "fast", "vision"]),
  mode: z.enum(["fast", "normal", "deep"]).optional(),
});

/**
 * POST /api/models/test: sends a tiny prompt through the router for one slot (spec 03
 * "task routing works"), records it in the usage meter, and reports which model answered.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { slot, mode } = await readJson(req, Body);
  await rateLimit(`routetest:${user._id.toHexString()}`, 10, 60, "That's 10 routing tests this minute.");
  const started = Date.now();
  try {
    const r = await runText({
      user,
      slot,
      mode,
      task: "routing-test",
      prompt: "Reply with exactly one word: ready",
      maxOutputTokens: 16,
    });
    return json({
      ok: true,
      provider: r.provider,
      model: r.model,
      slot: r.slot,
      reply: r.text.trim().slice(0, 80),
      latencyMs: Date.now() - started,
      inputTokens: r.usage.inputTokens ?? 0,
      outputTokens: r.usage.outputTokens ?? 0,
    });
  } catch (err) {
    if (err instanceof NoProviderError) return json({ ok: false, kind: "missing", message: err.message });
    if (err instanceof ProviderCallError) {
      return json({ ok: false, kind: err.kind, provider: err.provider, message: err.message });
    }
    throw err;
  }
});
