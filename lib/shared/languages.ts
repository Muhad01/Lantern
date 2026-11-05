// Spec 01, onboarding step A. English is the default; the rest are optional.
export const LANGUAGES = [
  { code: "en", label: "English", hello: "Hello" },
  { code: "zh-Hans", label: "简体中文", hello: "你好" },
  { code: "zh-Hant", label: "繁體中文", hello: "你好" },
  { code: "es", label: "Español", hello: "Hola" },
  { code: "ko", label: "한국어", hello: "안녕하세요" },
  { code: "ja", label: "日本語", hello: "こんにちは" },
  { code: "hi", label: "हिन्दी", hello: "नमस्ते" },
  { code: "ur", label: "اردو", hello: "السلام علیکم", note: "Urdu" },
  { code: "de", label: "Deutsch", hello: "Hallo" },
  { code: "fr", label: "Français", hello: "Bonjour" },
] as const;

export type Language = (typeof LANGUAGES)[number]["code"];
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [Language, ...Language[]];
export const DEFAULT_LANGUAGE: Language = "en";
