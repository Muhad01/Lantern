// Settings vocabulary shared by the browser and the server (specs 03, 04, 15).
import type { ProviderId } from "./providers";

export const SETTINGS_SECTIONS = [
  { id: "general", label: "General" },
  { id: "providers", label: "AI Providers & Keys" },
  { id: "models", label: "Models" },
  { id: "voice", label: "Voice" },
  { id: "integrations", label: "Integrations" },
  { id: "notifications", label: "Notifications" },
  { id: "memory", label: "Memory" },
  { id: "usage", label: "Usage" },
  { id: "data", label: "Data" },
  { id: "about", label: "About" },
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

/** Spec 04 teaching styles. */
export const EXPLANATION_MODES = [
  { id: "intuitive", label: "Intuitive", hint: "Analogies first" },
  { id: "step", label: "Step-by-step", hint: "One idea at a time" },
  { id: "rigorous", label: "Rigorous", hint: "Definitions and proofs" },
  { id: "eli5", label: "ELI5", hint: "Explain like I'm five" },
  { id: "exam", label: "Exam-focused", hint: "What's tested, common traps" },
] as const;
export type ExplanationMode = (typeof EXPLANATION_MODES)[number]["id"];
export const EXPLANATION_MODE_IDS = EXPLANATION_MODES.map((m) => m.id) as [
  ExplanationMode,
  ...ExplanationMode[],
];

export type ThemePref = "light" | "dark" | "system";
export type CaptionSize = "s" | "m" | "l";

export interface Accessibility {
  reducedMotion: boolean;
  captionSize: CaptionSize;
  highContrast: boolean;
  dyslexiaFont: boolean;
}
export const DEFAULT_ACCESSIBILITY: Accessibility = {
  reducedMotion: false,
  captionSize: "m",
  highContrast: false,
  dyslexiaFont: false,
};

// ---------- Model slots (spec 03 task routing) ----------

export const SLOTS = [
  { id: "main", label: "Main", usedBy: "Agent reasoning, teaching, lesson planning", kind: "llm" },
  { id: "fast", label: "Fast", usedBy: "Titles, classification, quick checks, feed ranking", kind: "llm" },
  { id: "vision", label: "Vision", usedBy: "Reading slides as images, whiteboard OCR", kind: "llm" },
  { id: "embeddings", label: "Embeddings", usedBy: "Searching your files (RAG)", kind: "embeddings" },
  { id: "tts", label: "Voice (TTS)", usedBy: "Voice narration", kind: "tts" },
  { id: "stt", label: "Listening (STT)", usedBy: "Voice input", kind: "stt" },
] as const;
export type SlotId = (typeof SLOTS)[number]["id"];
export const SLOT_IDS = SLOTS.map((s) => s.id) as [SlotId, ...SlotId[]];
export type LlmSlot = "main" | "fast" | "vision";

/** A slot choice: a provider model, or a local/browser engine. */
export type SlotChoice = { provider: ProviderId | "local" | "browser"; model: string };
export type ModelSlots = Partial<Record<SlotId, SlotChoice>>;

/** Free, on-device engines (spec 15) that need no key. */
export const LOCAL_ENGINES: Record<
  "embeddings" | "tts" | "stt",
  { choice: SlotChoice; label: string; badge: string }[]
> = {
  embeddings: [
    {
      choice: { provider: "local", model: "Xenova/bge-small-en-v1.5" },
      label: "bge-small-en-v1.5 (English)",
      badge: "Free · on server",
    },
    {
      choice: { provider: "local", model: "Xenova/multilingual-e5-small" },
      label: "multilingual-e5-small",
      badge: "Free · on server",
    },
  ],
  tts: [
    {
      choice: { provider: "browser", model: "kokoro" },
      label: "Kokoro (in your browser)",
      badge: "Free · on device",
    },
    {
      choice: { provider: "browser", model: "speechSynthesis" },
      label: "Browser voice (speechSynthesis)",
      badge: "Free · on device",
    },
  ],
  stt: [
    {
      choice: { provider: "browser", model: "whisper-base.en" },
      label: "Whisper (in your browser)",
      badge: "Free · on device",
    },
    { choice: { provider: "browser", model: "webspeech" }, label: "Web Speech API", badge: "Free · cloud" },
  ],
};

export const DEFAULT_SLOTS: Record<"embeddings" | "tts" | "stt", SlotChoice> = {
  embeddings: LOCAL_ENGINES.embeddings[0].choice,
  tts: LOCAL_ENGINES.tts[0].choice,
  stt: LOCAL_ENGINES.stt[0].choice,
};

// ---------- Voice (spec 15 §3 personas) ----------

export const VOICE_PERSONAS = [
  { id: "warm", label: "Warm", voice: "af_heart", speed: 1.0 },
  { id: "calm", label: "Calm", voice: "af_sky", speed: 0.95 },
  { id: "bright", label: "Bright", voice: "af_bella", speed: 1.05 },
  { id: "gentle", label: "Gentle", voice: "af_nicole", speed: 0.9 },
  { id: "professional", label: "Professional", voice: "bm_george", speed: 1.0 },
  { id: "lively", label: "Lively", voice: "am_puck", speed: 1.1 },
] as const;
export type VoicePersona = (typeof VOICE_PERSONAS)[number]["id"];
export const VOICE_PERSONA_IDS = VOICE_PERSONAS.map((v) => v.id) as [VoicePersona, ...VoicePersona[]];

export interface VoicePrefs {
  persona: VoicePersona;
  /** Playback rate multiplier, 0.5–3 (spec 07). */
  speed: number;
  autoListen: boolean;
}
export const DEFAULT_VOICE: VoicePrefs = { persona: "warm", speed: 1, autoListen: false };
