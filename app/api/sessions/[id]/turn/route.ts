import { z } from "zod";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { NoProviderError } from "@/lib/ai/router";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId } from "@/lib/server/activities";
import { runTurn } from "@/lib/teach/turn";
import type { TurnAction } from "@/lib/shared/teach";

type Ctx = RouteContext<"/api/sessions/[id]/turn">;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("continue") }),
  z.object({ action: z.literal("next") }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("goto"), keypoint: z.number().int().min(0).max(50) }),
  z.object({ action: z.literal("page"), page: z.number().int().min(1).max(10000) }),
  z.object({
    action: z.literal("user"),
    text: z.string().trim().min(1, "Say something first.").max(2000),
    interruptedSeq: z.number().int().min(0).nullable().optional(),
    fileIds: z.array(z.string().length(24)).max(10).optional(),
  }),
  z.object({
    action: z.literal("answer"),
    text: z.string().trim().max(500).optional(),
    optionIndex: z.number().int().min(0).max(9).nullable().optional(),
  }),
]);

/**
 * POST /api/sessions/:id/turn: one tutor turn, streamed as NDJSON lines (TurnLine). Closing the
 * request (an interruption) stops generation; segments already sent stay in the session log.
 */
export const POST = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = (await readJson(req, Body)) as TurnAction;
  await rateLimit(
    `turn:${user._id.toHexString()}`,
    40,
    60,
    "That's a lot of turns at once. Give it a moment.",
  );
  const id = parseId((await ctx.params).id);

  const gen = runTurn(user, id, body, req.signal);
  // Surface setup errors (not found, no provider) as normal JSON errors before streaming starts.
  const first = await gen.next();
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (!first.done) controller.enqueue(enc.encode(JSON.stringify(first.value) + "\n"));
    },
    async pull(controller) {
      try {
        const { value, done } = await gen.next();
        if (done) return controller.close();
        controller.enqueue(enc.encode(JSON.stringify(value) + "\n"));
      } catch (err) {
        console.error("[teach] turn failed", err);
        controller.enqueue(enc.encode(JSON.stringify({ kind: "error", error: errorMessage(err) }) + "\n"));
        controller.close();
      }
    },
    async cancel() {
      await gen.return(undefined);
    },
  });
  if (first.done) return json({ ok: true });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
});

function errorMessage(err: unknown) {
  if (err instanceof HttpError || err instanceof NoProviderError) return err.message;
  return "The tutor hit a problem. Try again.";
}
