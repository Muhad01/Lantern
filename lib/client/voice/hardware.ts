"use client";

/**
 * Spec 15 hardware fallback ladder for the on-device voice models, picked once per page load:
 * 1. WebGPU → Kokoro fp32 + Whisper base on the GPU.
 * 2. No WebGPU, decent CPU → Kokoro q8 + Whisper tiny on WebAssembly.
 * 3. Weak device or phone → the browser's own voice and speech recognition.
 * Only used while the learner hasn't picked engines in Settings › Voice.
 */
export type VoiceTier = "webgpu" | "wasm" | "weak";

let tier: Promise<VoiceTier> | null = null;

export function voiceTier(): Promise<VoiceTier> {
  if (!tier) tier = detect();
  return tier;
}

async function detect(): Promise<VoiceTier> {
  if (typeof navigator === "undefined") return "wasm";
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<unknown> };
    deviceMemory?: number;
    userAgentData?: { mobile?: boolean };
  };
  const mobile = nav.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(nav.userAgent);
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  if (mobile || cores <= 2 || memory <= 2) return "weak";
  try {
    if (nav.gpu && (await nav.gpu.requestAdapter())) return "webgpu";
  } catch {}
  return "wasm";
}

/** Kokoro runtime for a tier (null = use speechSynthesis instead). */
export function kokoroRuntime(t: VoiceTier): { device: "webgpu" | "wasm"; dtype: "fp32" | "q8" } | null {
  return t === "webgpu" ? { device: "webgpu", dtype: "fp32" } : t === "wasm" ? { device: "wasm", dtype: "q8" } : null;
}

/**
 * Whisper model and device for a tier and the learner's language (spec 15 §1b: English uses the
 * `.en` models; any other language swaps to the multilingual ones). Null = use Web Speech.
 */
export function whisperRuntime(t: VoiceTier, language: string): { model: string; device: "webgpu" | "wasm" } | null {
  const en = language === "en" ? ".en" : "";
  return t === "webgpu"
    ? { model: `whisper-base${en}`, device: "webgpu" }
    : t === "wasm"
      ? { model: `whisper-tiny${en}`, device: "wasm" }
      : null;
}

/** BCP-47 tag for the browser's speech recognition. */
export const speechLang = (language: string) =>
  ({ en: "en-US", ur: "ur-PK", hi: "hi-IN", es: "es-ES", de: "de-DE", fr: "fr-FR", ja: "ja-JP", ko: "ko-KR", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW" })[
    language
  ] ?? "en-US";
