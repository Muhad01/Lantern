import { z } from "zod";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const Body = z.object({
  type: z.enum(["bug", "idea", "other"]),
  text: z.string().trim().min(3, "Tell us a little more.").max(5000),
  conversationId: z.string().max(40).nullable().optional(),
  page: z.string().max(300).optional(),
});

/**
 * POST /api/feedback: forwards feedback to FEEDBACK_WEBHOOK_URL (e.g. a Slack/Discord/Zapier hook).
 * When no webhook is set, the browser opens a prefilled GitHub issue instead (spec 02).
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  const hook = process.env.FEEDBACK_WEBHOOK_URL;
  if (!hook) throw new HttpError(400, "Feedback webhook isn't set up on this server.");
  await rateLimit(`feedback:${user._id.toHexString()}`, 10, 60 * 60);

  const text = `[${body.type}] ${body.text}${body.conversationId ? `\nConversation: ${body.conversationId}` : ""}${body.page ? `\nPage: ${body.page}` : ""}\nFrom: ${user.email}`;
  const res = await fetch(hook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // `text` works for Slack and most hook relays; `content` for Discord.
    body: JSON.stringify({ ...body, text, content: text, from: user.email }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) throw new HttpError(502, "Couldn't send your feedback right now. Please try again.");
  return json({ ok: true });
});
