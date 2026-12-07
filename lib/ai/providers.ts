import "server-only";
import type { LanguageModel } from "ai";
import { createMistral } from "@ai-sdk/mistral";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { normaliseBaseUrl, type Credentials } from "@/lib/server/providers";
import type { ProviderId } from "@/lib/shared/providers";
import { rateAwareFetch } from "./queue";

/**
 * Builds a Vercel AI SDK language model for one call with the (already decrypted) credentials
 * (spec 15 §4). Clients are not cached, so a key never outlives the request that needed it.
 */
export function buildLanguageModel(provider: ProviderId, creds: Credentials, modelId: string): LanguageModel {
  switch (provider) {
    case "mistral":
      return createMistral({ apiKey: creds.key , fetch: rateAwareFetch })(modelId);
    case "gemini":
      return createGoogle({ apiKey: creds.key , fetch: rateAwareFetch })(modelId);
    case "groq":
      return createGroq({ apiKey: creds.key , fetch: rateAwareFetch })(modelId);
    case "openai":
      return createOpenAI({ apiKey: creds.key , fetch: rateAwareFetch })(modelId);
    case "anthropic":
      return createAnthropic({ apiKey: creds.key , fetch: rateAwareFetch })(modelId);
    case "openrouter":
      return createOpenAICompatible({
        name: "openrouter",
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: creds.key,
        headers: { "X-Title": "Lantern" },
        fetch: rateAwareFetch,
      })(modelId);
    case "ollama":
      // Ollama serves an OpenAI-compatible API under /v1.
      return createOpenAICompatible({
        name: "ollama",
        baseURL: `${normaliseBaseUrl(creds.baseUrl)}/v1`,
        fetch: rateAwareFetch,
      })(
        modelId,
      );
    case "openai_compat":
      return createOpenAICompatible({
        name: "openai_compat",
        baseURL: normaliseBaseUrl(creds.baseUrl),
        apiKey: creds.key || undefined,
        fetch: rateAwareFetch,
      })(modelId);
    default:
      throw new Error(`${provider} doesn't provide language models.`);
  }
}
