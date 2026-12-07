import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";

/**
 * Spec 15: a request gate per API key. Free tiers allow about one request per second per key
 * (Mistral free mode), and a server-wide key is shared by every user, so the gate is keyed by the
 * key itself, not the user. Calls wait their turn; the AI SDK's retries back off on 429s.
 */
const RPS: Record<string, number> = { mistral: 1 };
const next = new Map<string, number>();

/** Requests per second allowed for this key, or null when it isn't rate-gated. */
export function gateRps(provider: string, plan: string | null | undefined): number | null {
  return plan === "free" ? (RPS[provider] ?? null) : null;
}

/** Extra retries for rate-gated keys, so a 429 burst is ridden out instead of failing the turn. */
export const retriesFor = (provider: string, plan: string | null | undefined) => (gateRps(provider, plan) ? 4 : 2);

/** Waits until this key may send another request. */
export async function gate(provider: string, apiKey: string, plan: string | null | undefined) {
  const rps = gateRps(provider, plan);
  if (!rps) return;
  const id = `${provider}:${createHash("sha256").update(apiKey).digest("hex").slice(0, 16)}`;
  const gap = Math.ceil(1000 / rps) + 100;
  const now = Date.now();
  const at = Math.max(now, next.get(id) ?? 0);
  next.set(id, at + gap);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

// ---------- "Busy, retrying…" notice ----------

const rateListener = new AsyncLocalStorage<() => void>();

/** Calls `notify` whenever a provider answers 429 during the rest of this request. */
export function onRateLimited(notify: () => void) {
  rateListener.enterWith(notify);
}

/** fetch for provider clients: reports 429s to the current request's listener (the SDK still retries). */
export const rateAwareFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.status === 429) rateListener.getStore()?.();
  return res;
};
