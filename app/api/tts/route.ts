import { ObjectId } from "mongodb";
import { z } from "zod";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { synthesize } from "@/lib/ai/speech";
import { VOICE_PERSONA_IDS } from "@/lib/shared/settings";

const Body = z.object({
  text: z.string().trim().min(1).max(1200),
  persona: z.enum(VOICE_PERSONA_IDS).default("warm"),
  activityId: z.string().length(24).optional(),
});

/**
 * POST /api/tts { text, persona }: one sentence of narration through the user's TTS slot when it's
 * a provider voice (OpenAI, Gemini, Mistral, ElevenLabs). On-device engines never call this.
 * Returns base64 audio plus word timings when the provider gives them (ElevenLabs).
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  await rateLimit(
    `tts:${user._id.toHexString()}`,
    240,
    60,
    "That's a lot of narration at once. Give it a moment.",
  );
  const activityId =
    body.activityId && ObjectId.isValid(body.activityId) ? new ObjectId(body.activityId) : null;
  const { audio, mediaType, words } = await synthesize(user, body.text, body.persona, activityId);
  return json({ audio: Buffer.from(audio).toString("base64"), mediaType, words });
});
