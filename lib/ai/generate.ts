import "server-only";
import { APICallError, generateText } from "ai";
import type { ObjectId } from "mongodb";
import type { UserDoc } from "@/lib/server/db";
import { credentialsFor } from "@/lib/server/providers";
import { providerInfo } from "@/lib/shared/providers";
import type { LlmSlot } from "@/lib/shared/settings";
import { getModel, NoProviderError, type Mode } from "./router";
import { recordUsage } from "./usage";
import { gate, retriesFor } from "./queue";

/** A provider failure the UI can explain (spec 03 "Your OpenAI key was rejected / rate-limited"). */
export class ProviderCallError extends Error {
  constructor(
    public provider: string,
    public kind: "auth" | "rate" | "unavailable" | "other",
    message: string,
  ) {
    super(message);
  }
}


/**
 * Runs one text generation through the router and records its usage. Every LLM call in
 * Lantern should go through here so the usage meter sees it.
 */
export async function runText(opts: {
  user: UserDoc;
  slot: LlmSlot;
  mode?: Mode;
  task: string;
  prompt: string;
  instructions?: string;
  maxOutputTokens?: number;
  activityId?: ObjectId | null;
}) {
  const { model, provider, modelId, slot } = await getModel(opts.user, opts.slot, opts.mode);
  const creds = await credentialsFor(opts.user, provider);
  const freeTier = creds?.plan === "free";
  if (creds) await gate(provider, creds.key, creds.plan);

  try {
    const result = await generateText({
      model,
      prompt: opts.prompt,
      instructions: opts.instructions,
      maxOutputTokens: opts.maxOutputTokens,
      maxRetries: retriesFor(provider, creds?.plan),
      abortSignal: AbortSignal.timeout(60_000),
    });
    await recordUsage({
      user: opts.user,
      provider,
      model: modelId,
      task: opts.task,
      slot,
      activityId: opts.activityId,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      freeTier,
    });
    return { text: result.text, provider, model: modelId, slot, usage: result.usage };
  } catch (err) {
    throw toProviderError(provider, err);
  }
}

export function toProviderError(provider: string, err: unknown): ProviderCallError | NoProviderError {
  if (err instanceof NoProviderError || err instanceof ProviderCallError) return err;
  const name = providerInfo(provider)?.name ?? provider;
  // Retries wrap the last APICallError.
  const apiErr =
    err instanceof APICallError
      ? err
      : (err as { lastError?: unknown })?.lastError instanceof APICallError
        ? (err as { lastError: APICallError }).lastError
        : null;
  const status = apiErr?.statusCode;
  if (status === 401 || status === 403)
    return new ProviderCallError(provider, "auth", `Your ${name} key was rejected.`);
  if (status === 429) {
    return new ProviderCallError(
      provider,
      "rate",
      provider === "mistral"
        ? "Mistral free tier is busy, retrying didn't help."
        : `Your ${name} key is rate-limited right now.`,
    );
  }
  if (status && status >= 500)
    return new ProviderCallError(provider, "unavailable", `${name} is having trouble right now.`);
  console.error("[ai] call failed", err);
  return new ProviderCallError(
    provider,
    "other",
    `${name} couldn't answer: ${err instanceof Error ? err.message : "unknown error"}`,
  );
}
