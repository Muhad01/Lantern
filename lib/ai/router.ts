import "server-only";
import type { LanguageModel } from "ai";
import type { UserDoc } from "@/lib/server/db";
import { availableProviders, credentialsFor, modelsFor, PROVIDER_ORDER } from "@/lib/server/providers";
import { providerInfo, type ProviderId } from "@/lib/shared/providers";
import { DEFAULT_SLOTS, type LlmSlot, type SlotChoice, type SlotId } from "@/lib/shared/settings";
import { buildLanguageModel } from "./providers";

/**
 * Preferred model per provider per slot. Spec 15: Mistral free mode is the default stack
 * (medium for main, small for fast). The first id the provider actually lists wins; otherwise
 * the first model it lists.
 */
const PREFERRED: Record<LlmSlot, Partial<Record<ProviderId, string[]>>> = {
  main: {
    mistral: ["mistral-medium-latest", "mistral-large-latest", "mistral-small-latest"],
    gemini: ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-pro"],
    groq: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"],
    openai: ["gpt-5-mini", "gpt-4.1-mini", "gpt-4o-mini"],
    anthropic: ["claude-sonnet-5-5", "claude-haiku-5-5"],
  },
  fast: {
    mistral: ["mistral-small-latest", "ministral-8b-latest"],
    gemini: ["gemini-2.5-flash-lite", "gemini-flash-lite-latest", "gemini-2.5-flash"],
    groq: ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"],
    openai: ["gpt-5-nano", "gpt-4.1-nano", "gpt-4o-mini"],
    anthropic: ["claude-haiku-5-5"],
  },
  vision: {
    mistral: ["mistral-medium-latest", "pixtral-large-latest", "mistral-small-latest"],
    gemini: ["gemini-2.5-flash", "gemini-flash-latest"],
    openai: ["gpt-4.1-mini", "gpt-4o-mini"],
    anthropic: ["claude-sonnet-5-5", "claude-haiku-5-5"],
  },
};

export function defaultModelFor(provider: ProviderId, slot: LlmSlot, models: string[]): string | null {
  return PREFERRED[slot][provider]?.find((m) => models.includes(m)) ?? models[0] ?? null;
}

const isLlm = (s: SlotId): s is LlmSlot => s === "main" || s === "fast" || s === "vision";

/**
 * The model a slot resolves to for this user: their choice when its provider still works,
 * otherwise the free-first default. Returns null when no provider is available.
 */
export async function resolveSlot(
  user: UserDoc,
  slot: SlotId,
): Promise<(SlotChoice & { isDefault: boolean }) | null> {
  // Spec 02 stored the header pick as `mainModel`; it still counts as the main slot.
  const chosen = user.modelSlots?.[slot] ?? (slot === "main" ? (user.mainModel ?? undefined) : undefined);
  if (!isLlm(slot)) {
    if (chosen && (chosen.provider === "local" || chosen.provider === "browser"))
      return { ...chosen, isDefault: false };
    if (chosen) {
      const ok = (await modelsFor(user, chosen.provider as ProviderId)).ok;
      if (ok) return { ...chosen, isDefault: false };
    }
    return { ...DEFAULT_SLOTS[slot], isDefault: true };
  }

  const available = (await availableProviders(user, "llm")).map((a) => a.provider);
  if (chosen && available.includes(chosen.provider as ProviderId)) {
    const list = await modelsFor(user, chosen.provider as ProviderId);
    if (list.ok && (list.models.includes(chosen.model) || chosen.provider === "openai_compat")) {
      return { ...chosen, isDefault: false };
    }
  }
  for (const provider of PROVIDER_ORDER.filter((p) => available.includes(p))) {
    const list = await modelsFor(user, provider);
    const creds = provider === "openai_compat" ? await credentialsFor(user, provider) : null;
    const models = list.ok ? list.models : [];
    const model = creds?.modelId ?? defaultModelFor(provider, slot, models);
    if (list.ok && model) return { provider, model, isDefault: true };
  }
  return null;
}

export type Mode = "fast" | "normal" | "deep";

export class NoProviderError extends Error {
  constructor() {
    super("Connect an AI provider to start.");
  }
}

/**
 * spec 03 `getModel(userId, slot)`: a ready Vercel AI SDK model with the decrypted key.
 * The composer mode maps onto slots: Fast → `fast` for everything; Deep → `main` + deep flag.
 */
export async function getModel(
  user: UserDoc,
  slot: LlmSlot,
  mode: Mode = "normal",
): Promise<{ model: LanguageModel; provider: ProviderId; modelId: string; slot: LlmSlot; deep: boolean }> {
  const effective: LlmSlot = mode === "fast" ? "fast" : mode === "deep" && slot === "fast" ? "main" : slot;
  const choice = await resolveSlot(user, effective);
  if (!choice || choice.provider === "local" || choice.provider === "browser") throw new NoProviderError();
  const provider = choice.provider as ProviderId;
  if (providerInfo(provider)?.kind !== "llm") throw new NoProviderError();
  const creds = await credentialsFor(user, provider);
  if (!creds) throw new NoProviderError();
  return {
    model: buildLanguageModel(provider, creds, choice.model),
    provider,
    modelId: choice.model,
    slot: effective,
    deep: mode === "deep",
  };
}
