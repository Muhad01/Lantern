// AI providers (spec 03 table, defaults from spec 15). Shared by onboarding, Settings and the server.

export type ProviderKind = "llm" | "tts" | "search";

export interface ProviderInfo {
  id: string;
  name: string;
  logo: string;
  blurb: string;
  /** Spec 03 "Used for" column. */
  usedFor: string;
  kind: ProviderKind;
  keyUrl: string;
  badges: string[];
  needsKey: boolean;
  /** Ollama and custom OpenAI-compatible servers take a base URL. */
  needsBaseUrl: boolean;
  /** Custom OpenAI-compatible servers also take a model id. */
  needsModelId: boolean;
  /** Example server address for self-hosted providers. */
  baseUrlHint?: string;
  /** Shown in onboarding step C (chat providers only). */
  onboarding: boolean;
  note?: string;
}

export const PROVIDERS = [
  {
    id: "mistral",
    name: "Mistral",
    logo: "M",
    blurb: "Lantern's free default: open-weight models, EU hosted.",
    usedFor: "Chat, vision, embeddings, OCR, speech",
    kind: "llm",
    keyUrl: "https://console.mistral.ai/api-keys",
    badges: ["Free mode", "Recommended"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
    note: "Free-mode requests may be used by Mistral to improve their models. Use a paid key or a local model for sensitive material.",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    logo: "G",
    blurb: "Fast multimodal models with a free tier.",
    usedFor: "Chat, vision, speech, embeddings",
    kind: "llm",
    keyUrl: "https://aistudio.google.com/apikey",
    badges: ["Free tier"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "groq",
    name: "Groq",
    logo: "Gq",
    blurb: "Very fast open models; great for the fast slot.",
    usedFor: "Fast chat, Whisper speech-to-text",
    kind: "llm",
    keyUrl: "https://console.groq.com/keys",
    badges: ["Free tier"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "openai",
    name: "OpenAI",
    logo: "O",
    blurb: "Strong reasoning and vision.",
    usedFor: "Chat, vision, speech, Whisper, embeddings",
    kind: "llm",
    keyUrl: "https://platform.openai.com/api-keys",
    badges: [],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "anthropic",
    name: "Anthropic",
    logo: "A",
    blurb: "Careful, long-context models.",
    usedFor: "Chat, vision",
    kind: "llm",
    keyUrl: "https://console.anthropic.com/settings/keys",
    badges: [],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    logo: "R",
    blurb: "One key, many providers (including :free models).",
    usedFor: "Any model via one key",
    kind: "llm",
    keyUrl: "https://openrouter.ai/keys",
    badges: [],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "ollama",
    name: "Ollama",
    logo: "Ol",
    blurb: "Run models on your own machine.",
    usedFor: "Chat, embeddings",
    kind: "llm",
    keyUrl: "https://ollama.com/download",
    badges: ["Local"],
    needsKey: false,
    needsBaseUrl: true,
    needsModelId: false,
    onboarding: true,
  },
  {
    id: "openai_compat",
    name: "OpenAI-compatible",
    logo: "{}",
    blurb: "LM Studio, Together, vLLM or any server with an OpenAI-style API.",
    usedFor: "Chat",
    kind: "llm",
    keyUrl: "https://lmstudio.ai/docs/app/api",
    badges: ["Custom"],
    needsKey: false,
    needsBaseUrl: true,
    needsModelId: true,
    onboarding: false,
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    logo: "11",
    blurb: "Premium text-to-speech voices.",
    usedFor: "Premium voices",
    kind: "tts",
    keyUrl: "https://elevenlabs.io/app/settings/api-keys",
    badges: ["Optional"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: false,
  },
  {
    id: "piper",
    name: "Piper",
    logo: "Pi",
    blurb: "Free, fast self-hosted voices in many languages (runs on a CPU).",
    usedFor: "Voice narration",
    kind: "tts",
    keyUrl: "https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md",
    badges: ["Free", "Self-hosted"],
    needsKey: false,
    needsBaseUrl: true,
    needsModelId: false,
    baseUrlHint: "http://localhost:5000",
    onboarding: false,
    note: "Start it with: python3 -m piper.http_server -m en_US-lessac-medium. Check each voice's license before sharing what it narrates.",
  },
  {
    id: "searxng",
    name: "SearXNG",
    logo: "Sx",
    blurb: "Free, private metasearch you host yourself.",
    usedFor: "Web research",
    kind: "search",
    keyUrl: "https://docs.searxng.org/admin/installation.html",
    badges: ["Free", "Self-hosted"],
    needsKey: false,
    needsBaseUrl: true,
    needsModelId: false,
    baseUrlHint: "http://localhost:8888",
    onboarding: false,
    note: "Enable the JSON format in SearXNG's settings.yml (search → formats: [html, json]).",
  },
  {
    id: "tavily",
    name: "Tavily",
    logo: "T",
    blurb: "Web search built for AI agents.",
    usedFor: "Web research",
    kind: "search",
    keyUrl: "https://app.tavily.com/home",
    badges: ["Optional"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: false,
  },
  {
    id: "brave",
    name: "Brave Search",
    logo: "B",
    blurb: "Independent web search API.",
    usedFor: "Web research",
    kind: "search",
    keyUrl: "https://api-dashboard.search.brave.com/app/keys",
    badges: ["Optional"],
    needsKey: true,
    needsBaseUrl: false,
    needsModelId: false,
    onboarding: false,
  },
] as const satisfies readonly ProviderInfo[];

export type ProviderId = (typeof PROVIDERS)[number]["id"];
export const PROVIDER_IDS = PROVIDERS.map((p) => p.id) as [ProviderId, ...ProviderId[]];
export const LLM_PROVIDER_IDS = PROVIDERS.filter((p) => p.kind === "llm").map((p) => p.id) as ProviderId[];
export const DEFAULT_OLLAMA_URL = "http://localhost:11434";

export function providerInfo(id: string): ProviderInfo | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
