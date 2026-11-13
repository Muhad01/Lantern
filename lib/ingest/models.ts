import "server-only";
import { generateText, transcribe } from "ai";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import { createMistral } from "@ai-sdk/mistral";
import type { UserDoc } from "@/lib/server/db";
import { availableProviders, credentialsFor } from "@/lib/server/providers";
import { getModel, NoProviderError, resolveSlot } from "@/lib/ai/router";
import { recordUsage } from "@/lib/ai/usage";
import type { ProviderId } from "@/lib/shared/providers";
import { IngestError } from "./pdf";
import { ocrText, tesseractLang } from "./ocrwords";
import { gate } from "@/lib/ai/queue";

/**
 * Vision OCR / description of a page image through the user's vision slot (spec 06: scanned
 * pages → vision model OCR; images → description + OCR).
 */
export async function visionRead(
  user: UserDoc,
  image: Uint8Array,
  mode: "ocr" | "describe",
  mediaType: "image/png" | "image/jpeg",
) {
  let m;
  try {
    m = await getModel(user, "vision");
  } catch (err) {
    if (err instanceof NoProviderError)
      throw new IngestError("Reading scanned pages and images needs an AI provider. Add one in Settings.");
    throw err;
  }
  const creds = await credentialsFor(user, m.provider);
  if (creds) await gate(m.provider, creds.key, creds.plan);
  const prompt =
    mode === "ocr"
      ? "Transcribe all text on this page exactly, in reading order. Keep headings and bullet structure as plain text. Describe any diagram in one short bracketed line. Output only the transcription."
      : "This is an image from a student's study material. First describe what it shows in 2–4 sentences (diagrams, charts, labels). Then, under the heading 'Text:', transcribe any text in it exactly.";
  const r = await generateText({
    model: m.model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image", image, mediaType },
        ],
      },
    ],
    maxOutputTokens: 2000,
    maxRetries: 2,
  });
  await recordUsage({
    user,
    provider: m.provider,
    model: m.modelId,
    task: "ingest-ocr",
    slot: "vision",
    inputTokens: r.usage.inputTokens,
    outputTokens: r.usage.outputTokens,
    freeTier: creds?.plan === "free",
  });
  return r.text.trim();
}

const STT_DEFAULTS: Partial<Record<ProviderId, string>> = {
  groq: "whisper-large-v3-turbo",
  openai: "whisper-1",
  mistral: "voxtral-mini-latest",
};

/** The provider STT model for transcribing uploads: the user's STT slot, else the first that can. */
export async function sttModel(user: UserDoc) {
  const slot = await resolveSlot(user, "stt");
  let provider: ProviderId | null = null;
  let modelId: string | null = null;
  if (slot && slot.provider in STT_DEFAULTS) {
    provider = slot.provider as ProviderId;
    modelId = slot.model;
  } else {
    const avail = (await availableProviders(user)).map((a) => a.provider);
    provider = (["groq", "openai", "mistral"] as ProviderId[]).find((p) => avail.includes(p)) ?? null;
    modelId = provider ? STT_DEFAULTS[provider]! : null;
  }
  if (!provider || !modelId) {
    throw new IngestError(
      "Transcribing audio and video needs a Groq, OpenAI or Mistral key. Add one in Settings.",
    );
  }
  const creds = (await credentialsFor(user, provider))!;
  const model =
    provider === "groq"
      ? createGroq({ apiKey: creds.key }).transcription(modelId)
      : provider === "openai"
        ? createOpenAI({ apiKey: creds.key }).transcription(modelId)
        : createMistral({ apiKey: creds.key }).transcription(modelId);
  return { model, provider, modelId, freeTier: creds.plan === "free" };
}

export async function transcribePart(
  user: UserDoc,
  stt: Awaited<ReturnType<typeof sttModel>>,
  audio: Buffer,
  seconds: number,
) {
  const r = await transcribe({ model: stt.model, audio: new Uint8Array(audio), maxRetries: 2 });
  await recordUsage({
    user,
    provider: stt.provider,
    model: stt.modelId,
    task: "ingest-stt",
    slot: "stt",
    audioSeconds: r.durationInSeconds ?? seconds,
    freeTier: stt.freeTier,
  });
  return {
    text: r.text,
    segments: (r.segments ?? []).map((s) => ({ start: s.startSecond, end: s.endSecond, text: s.text })),
    duration: r.durationInSeconds ?? seconds,
  };
}

/**
 * Text of one scanned page (spec 15 OCR chain): Mistral OCR when a Mistral key is connected (best
 * quality), else the vision model, else Tesseract on the server (free, no provider needed).
 */
export async function ocrPage(user: UserDoc, png: Buffer): Promise<string> {
  const mistral = await credentialsFor(user, "mistral");
  if (mistral) {
    try {
      return await mistralOcr(user, mistral, png);
    } catch (err) {
      console.warn("[ingest] Mistral OCR failed, trying the vision model", err);
    }
  }
  try {
    return await visionRead(user, png, "ocr", "image/png");
  } catch (err) {
    // Only "no provider" falls through to Tesseract; provider errors are real failures.
    if (!(err instanceof IngestError)) throw err;
  }
  const text = (await ocrText(png, tesseractLang(user.language))).trim();
  if (!text) throw new IngestError("This page has no readable text.");
  return text;
}

async function mistralOcr(user: UserDoc, creds: { key: string; plan: "free" | "paid" }, png: Buffer): Promise<string> {
  await gate("mistral", creds.key, creds.plan);
  const res = await fetch("https://api.mistral.ai/v1/ocr", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "mistral-ocr-latest",
      document: { type: "image_url", image_url: `data:image/png;base64,${png.toString("base64")}` },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Mistral OCR returned ${res.status}`);
  const data = (await res.json()) as { pages?: { markdown?: string }[] };
  await recordUsage({
    user,
    provider: "mistral",
    model: "mistral-ocr-latest",
    task: "ingest-ocr",
    slot: "vision",
    freeTier: creds.plan === "free",
  });
  return (data.pages ?? []).map((p) => p.markdown ?? "").join("\n\n").trim();
}
