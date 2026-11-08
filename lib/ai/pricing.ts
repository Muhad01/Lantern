/**
 * Price table for the usage meter (spec 03). USD per 1M tokens, list prices for pay-as-you-go
 * API use. Community-maintained: prices change, so check the provider's pricing page and send a
 * PR when they do. Models not listed here are still counted, but their cost shows as unknown.
 */
export const PRICES_AS_OF = "2026-11";

type Price = { input: number; output: number };

export const PRICES: Record<string, Record<string, Price>> = {
  mistral: {
    "mistral-small-latest": { input: 0.1, output: 0.3 },
    "mistral-medium-latest": { input: 0.4, output: 2.0 },
    "mistral-large-latest": { input: 2.0, output: 6.0 },
    "ministral-8b-latest": { input: 0.1, output: 0.1 },
  },
  gemini: {
    "gemini-2.5-flash": { input: 0.3, output: 2.5 },
    "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
    "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  },
  groq: {
    "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
    "llama-3.1-8b-instant": { input: 0.05, output: 0.08 },
  },
  openai: {
    "gpt-4o-mini": { input: 0.15, output: 0.6 },
    "gpt-4.1-mini": { input: 0.4, output: 1.6 },
    "gpt-4.1-nano": { input: 0.1, output: 0.4 },
    "gpt-5-mini": { input: 0.25, output: 2.0 },
    "gpt-5-nano": { input: 0.05, output: 0.4 },
  },
};

/** Engines that never cost anything: local models, browser voice, the user's own machine. */
const FREE_PROVIDERS = new Set(["local", "browser", "ollama"]);

/**
 * Estimated cost of one call. `freeTier` keys (e.g. Mistral free mode) cost $0.
 * Returns null when the model has no listed price.
 */
export function estimateCost(
  provider: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
  freeTier = false,
): number | null {
  if (freeTier || FREE_PROVIDERS.has(provider)) return 0;
  const p = PRICES[provider]?.[model];
  if (!p) return null;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
