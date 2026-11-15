import { transcribe } from "ai";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import { createMistral } from "@ai-sdk/mistral";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { credentialsFor } from "@/lib/server/providers";
import { resolveSlot } from "@/lib/ai/router";
import { recordUsage } from "@/lib/ai/usage";
import { toProviderError } from "@/lib/ai/generate";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // provider limit for one request

/**
 * POST /api/stt (multipart "audio"): composer dictation through the user's STT slot when it's a
 * provider model (Groq / OpenAI Whisper, Mistral Voxtral). On-device engines never call this.
 */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`stt:${user._id.toHexString()}`, 30, 60, "That's a lot of dictation. Give it a minute.");

  const slot = await resolveSlot(user, "stt");
  if (!slot || slot.provider === "browser" || slot.provider === "local") {
    throw new HttpError(400, "Your listening engine runs in the browser.");
  }
  const provider = slot.provider;
  const creds = await credentialsFor(user, provider);
  if (!creds) throw new HttpError(400, "Reconnect your provider to use it for listening.");

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File) || audio.size === 0) throw new HttpError(400, "No audio received.");
  if (audio.size > MAX_AUDIO_BYTES)
    throw new HttpError(413, "That recording is too long. Try shorter bursts.");

  const model =
    provider === "groq"
      ? createGroq({ apiKey: creds.key }).transcription(slot.model)
      : provider === "openai"
        ? createOpenAI({ apiKey: creds.key }).transcription(slot.model)
        : provider === "mistral"
          ? createMistral({ apiKey: creds.key }).transcription(slot.model)
          : null;
  if (!model) throw new HttpError(400, "That provider can't transcribe audio here yet.");

  try {
    const result = await transcribe({
      model,
      audio: new Uint8Array(await audio.arrayBuffer()),
      abortSignal: AbortSignal.timeout(60_000),
    });
    const seconds = Number(form?.get("seconds")) || result.durationInSeconds || 0;
    await recordUsage({
      user,
      provider,
      model: slot.model,
      task: "stt",
      slot: "stt",
      audioSeconds: seconds,
      freeTier: creds.plan === "free",
    });
    return json({ text: result.text.trim() });
  } catch (err) {
    const pe = toProviderError(provider, err);
    throw new HttpError(502, pe.message);
  }
});
