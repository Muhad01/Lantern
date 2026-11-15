import "server-only";
import { ObjectId } from "mongodb";
import { generateSpeech } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import type { UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { credentialsFor, normaliseBaseUrl } from "@/lib/server/providers";
import { resolveSlot } from "@/lib/ai/router";
import { recordUsage } from "@/lib/ai/usage";
import { toProviderError } from "@/lib/ai/generate";
import { VOICE_PERSONAS, type VoicePersona } from "@/lib/shared/settings";
import type { ProviderId } from "@/lib/shared/providers";

/** Spec 07 voice personas → each provider's closest voice, plus a speaking-style prompt. */
const VOICES: Record<VoicePersona, { openai: string; gemini: string; eleven: string; style: string }> = {
  warm: {
    openai: "coral",
    gemini: "Sulafat",
    eleven: "21m00Tcm4TlvDq8ikWAM",
    style: "Warm, close and natural, like a friendly tutor sitting next to the learner.",
  },
  calm: {
    openai: "sage",
    gemini: "Umbriel",
    eleven: "EXAVITQu4vr4xnSDxMaL",
    style: "Calm and even, easy to listen to for a long time.",
  },
  bright: {
    openai: "nova",
    gemini: "Zephyr",
    eleven: "AZnzlk1XvdvUeBnXmlld",
    style: "Bright and energetic, upbeat but clear.",
  },
  gentle: {
    openai: "shimmer",
    gemini: "Vindemiatrix",
    eleven: "MF3mGyEYCl7XYWbV9V6O",
    style: "Soft, gentle and unhurried.",
  },
  professional: {
    openai: "onyx",
    gemini: "Charon",
    eleven: "pNInz6obpgDQGcFmaJgB",
    style: "Crisp and confident, like a lecturer in a lecture hall.",
  },
  lively: {
    openai: "ballad",
    gemini: "Sadachbia",
    eleven: "TxGEqnHWrfWFTfGW9XjX",
    style: "Lively and quick-paced, with natural enthusiasm.",
  },
};

export type Word = { w: string; start: number; end: number };
export type Speech = { audio: Uint8Array; mediaType: string; words: Word[] | null };

/** True when the user's TTS slot is a provider voice (not an on-device engine). */
export async function hasProviderVoice(user: UserDoc) {
  const slot = await resolveSlot(user, "tts");
  return Boolean(slot && slot.provider !== "browser" && slot.provider !== "local");
}

/**
 * One piece of narration through the user's TTS slot when it's a provider voice (OpenAI, Gemini,
 * Mistral, ElevenLabs). Records usage. Throws HttpError(400) for on-device engines.
 */
export async function synthesize(
  user: UserDoc,
  text: string,
  persona: VoicePersona,
  activityId: ObjectId | null,
): Promise<Speech> {
  const slot = await resolveSlot(user, "tts");
  if (!slot || slot.provider === "browser" || slot.provider === "local")
    throw new HttpError(400, "Your voice engine runs in the browser.");
  const provider = slot.provider as ProviderId;
  const creds = await credentialsFor(user, provider);
  if (!creds) throw new HttpError(400, "Reconnect your voice provider in Settings › API keys.");
  const v = VOICES[persona];

  let audio: Uint8Array;
  let mediaType: string;
  let words: Word[] | null = null;
  try {
    if (provider === "piper") {
      // Self-hosted Piper HTTP server (spec 15): WAV out; persona speed via length_scale.
      const speed = VOICE_PERSONAS.find((p) => p.id === persona)?.speed ?? 1;
      const res = await fetch(normaliseBaseUrl(creds.baseUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: slot.model, length_scale: 1 / speed }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new HttpError(502, `Piper couldn't speak that (${res.status}).`);
      audio = new Uint8Array(await res.arrayBuffer());
      mediaType = "audio/wav";
    } else if (provider === "elevenlabs") {
      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${v.eleven}/with-timestamps?output_format=mp3_44100_128`,
        {
          method: "POST",
          headers: { "xi-api-key": creds.key, "Content-Type": "application/json" },
          body: JSON.stringify({ text, model_id: slot.model }),
          signal: AbortSignal.timeout(30_000),
        },
      );
      if (!res.ok) throw new HttpError(502, `ElevenLabs couldn't speak that (${res.status}).`);
      const data = (await res.json()) as {
        audio_base64: string;
        alignment?: {
          characters: string[];
          character_start_times_seconds: number[];
          character_end_times_seconds: number[];
        };
      };
      audio = Buffer.from(data.audio_base64, "base64");
      mediaType = "audio/mpeg";
      if (data.alignment) words = wordsFromChars(data.alignment);
    } else {
      const model =
        provider === "openai"
          ? createOpenAI({ apiKey: creds.key }).speech(slot.model)
          : provider === "gemini"
            ? createGoogle({ apiKey: creds.key }).speech(slot.model)
            : provider === "mistral"
              ? createMistral({ apiKey: creds.key }).speech(slot.model)
              : null;
      if (!model) throw new HttpError(400, "That provider can't speak here yet.");
      const r = await generateSpeech({
        model,
        text,
        voice: provider === "mistral" ? undefined : provider === "openai" ? v.openai : v.gemini,
        instructions: provider === "openai" ? v.style : undefined,
        outputFormat: provider === "openai" ? "mp3" : undefined,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(30_000),
      });
      audio = r.audio.uint8Array;
      mediaType = r.audio.mediaType || "audio/mpeg";
      // Raw PCM (Gemini) → WAV so the browser can play it.
      if (/pcm|l16/i.test(mediaType)) {
        audio = pcmToWav(audio, Number(/rate=(\d+)/.exec(mediaType)?.[1]) || 24000);
        mediaType = "audio/wav";
      }
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, toProviderError(provider, err).message);
  }

  // ~15 characters per second of speech; good enough for the meter.
  await recordUsage({
    user,
    provider,
    model: slot.model,
    task: "tts",
    slot: "tts",
    activityId,
    audioSeconds: words?.length ? words[words.length - 1].end : text.length / 15,
    freeTier: creds.plan === "free",
  });
  return { audio, mediaType, words };
}

// ---------- Kokoro on the server (spec 14 narration when the voice engine is on-device) ----------

type Kokoro = {
  generate: (
    text: string,
    o: { voice: string; speed?: number },
  ) => Promise<{ toWav: () => ArrayBuffer }>;
};
let kokoro: Promise<Kokoro> | null = null;

/** Free on-server narration with the same Kokoro voices the browser uses (~90 MB, downloaded once). */
export async function kokoroSpeech(text: string, persona: VoicePersona): Promise<Speech> {
  if (!kokoro) {
    kokoro = import("kokoro-js").then(
      (m) =>
        m.KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: "q8",
          device: "cpu",
        }) as unknown as Promise<Kokoro>,
    );
    kokoro.catch(() => {
      kokoro = null;
    });
  }
  const p = VOICE_PERSONAS.find((v) => v.id === persona) ?? VOICE_PERSONAS[0];
  const out = await (await kokoro).generate(text, { voice: p.voice, speed: p.speed });
  return { audio: new Uint8Array(out.toWav()), mediaType: "audio/wav", words: null };
}

function wordsFromChars(a: {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}): Word[] {
  const out: Word[] = [];
  let cur: Word | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) out.push(cur);
      cur = null;
      return;
    }
    if (!cur) cur = { w: "", start: a.character_start_times_seconds[i], end: 0 };
    cur.w += ch;
    cur.end = a.character_end_times_seconds[i];
  });
  if (cur) out.push(cur);
  return out;
}

function pcmToWav(pcm: Uint8Array, rate: number): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, Buffer.from(pcm)]);
}
