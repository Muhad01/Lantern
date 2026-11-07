import "server-only";
import { z } from "zod";
import type { ApiKeyDoc, UserDoc } from "./db";
import { HttpError } from "./http";
import { credentialsFor, customBaseUrlsAllowed, normaliseBaseUrl, type Credentials } from "./providers";
import { providerInfo, PROVIDER_IDS, type ProviderId } from "@/lib/shared/providers";
import type { ApiKeySummary } from "@/lib/shared/me";

export const KeyInput = z.object({
  provider: z.enum(PROVIDER_IDS),
  key: z.string().trim().max(500).optional(),
  baseUrl: z.string().trim().max(500).optional(),
  modelId: z.string().trim().max(200).optional(),
  plan: z.enum(["free", "paid"]).optional(),
});
export type KeyInput = z.infer<typeof KeyInput>;

export function summary(doc: ApiKeyDoc): ApiKeySummary {
  return {
    provider: doc.provider,
    last4: doc.last4,
    baseUrl: doc.baseUrl,
    modelId: doc.modelId ?? null,
    plan: doc.plan ?? null,
    status: doc.status,
    lastTestedAt: doc.lastTestedAt.toISOString(),
  };
}

/**
 * Credentials to test: what the user just typed, or (when they typed nothing) the saved key.
 * Validates base URLs, which the server will fetch.
 */
export async function credentialsToTest(
  user: UserDoc,
  input: KeyInput,
): Promise<{ creds: Credentials; fromSaved: boolean }> {
  const info = providerInfo(input.provider)!;
  const typed = Boolean(input.key || input.baseUrl || input.modelId);
  if (!typed) {
    const saved = await credentialsFor(user, input.provider);
    if (!saved) throw new HttpError(400, "Paste a key first.");
    return { creds: saved, fromSaved: saved.source === "user" };
  }
  let baseUrl: string | null = null;
  if (info.needsBaseUrl) {
    if (!customBaseUrlsAllowed())
      throw new HttpError(403, "Custom server addresses are turned off on this server.");
    try {
      baseUrl = normaliseBaseUrl(input.baseUrl);
    } catch {
      throw new HttpError(400, "Enter a valid http:// or https:// address.");
    }
  }
  if (info.needsKey && !input.key) throw new HttpError(400, "Paste your API key first.");
  if (info.needsModelId && !input.modelId) throw new HttpError(400, "Enter the model id to use.");
  return {
    creds: {
      key: input.key ?? "",
      baseUrl,
      modelId: input.modelId ?? null,
      source: "user",
      plan: input.plan ?? "paid",
    },
    fromSaved: false,
  };
}

export const providerIdOrThrow = (p: string): ProviderId => {
  if (!PROVIDER_IDS.includes(p as ProviderId)) throw new HttpError(404, "Unknown provider.");
  return p as ProviderId;
};
