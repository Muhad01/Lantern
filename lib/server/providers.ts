import "server-only";
import type { ObjectId } from "mongodb";
import { collections, type UserDoc } from "./db";
import { decryptSecret } from "./crypto";
import { env } from "./env";
import { providerInfo, type ProviderId, type ProviderKind } from "@/lib/shared/providers";

/**
 * Keys configured on the server (.env). Spec 03: used as defaults, shown as "Configured by server".
 * Ollama and OpenAI-compatible servers are configured by base URL.
 */
const SERVER_ENV: Record<ProviderId, string> = {
  mistral: "MISTRAL_API_KEY",
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  ollama: "OLLAMA_BASE_URL",
  openai_compat: "OPENAI_COMPAT_BASE_URL",
  elevenlabs: "ELEVENLABS_API_KEY",
  tavily: "TAVILY_API_KEY",
  brave: "BRAVE_API_KEY",
  piper: "PIPER_URL",
  searxng: "SEARXNG_URL",
};

export function serverConfiguredProviders(): ProviderId[] {
  return (Object.keys(SERVER_ENV) as ProviderId[]).filter((p) => Boolean(process.env[SERVER_ENV[p]]));
}

const isKind = (p: ProviderId, kind?: ProviderKind) => !kind || providerInfo(p)?.kind === kind;

/** True when the user (or the server) has at least one working language-model provider. */
export async function userHasAiKey(userId: ObjectId): Promise<boolean> {
  if (serverConfiguredProviders().some((p) => isKind(p, "llm"))) return true;
  const { apiKeys } = await collections();
  const docs = await apiKeys.find({ userId, status: "connected" }, { projection: { provider: 1 } }).toArray();
  return docs.some((d) => isKind(d.provider, "llm"));
}

// ---------- Credentials ----------

export type Credentials = {
  key: string;
  baseUrl: string | null;
  modelId: string | null;
  source: "user" | "server";
  plan: "free" | "paid";
};

/** Providers whose keys usually start on a free tier (spec 15). */
export const FREE_TIER_DEFAULT = new Set<ProviderId>(["mistral", "gemini", "groq"]);
const defaultPlan = (p: ProviderId): "free" | "paid" => (FREE_TIER_DEFAULT.has(p) ? "free" : "paid");

/** The user's own key wins over the server's; decrypted only here, server-side (spec 03). */
export async function credentialsFor(user: UserDoc, provider: ProviderId): Promise<Credentials | null> {
  const { apiKeys } = await collections();
  const doc = await apiKeys.findOne({ userId: user._id, provider, status: "connected" });
  if (doc) {
    const key =
      doc.ciphertext && doc.iv && doc.authTag
        ? decryptSecret({
            ciphertext: Buffer.from(doc.ciphertext.buffer),
            iv: Buffer.from(doc.iv.buffer),
            authTag: Buffer.from(doc.authTag.buffer),
          })
        : "";
    return {
      key,
      baseUrl: doc.baseUrl,
      modelId: doc.modelId ?? null,
      source: "user",
      plan: doc.plan ?? defaultPlan(provider),
    };
  }
  const envValue = process.env[SERVER_ENV[provider]];
  if (!envValue) return null;
  const plan =
    (process.env[`${provider.toUpperCase()}_PLAN`] as "free" | "paid" | undefined) ?? defaultPlan(provider);
  if (provider === "ollama" || provider === "piper" || provider === "searxng")
    return { key: "", baseUrl: envValue, modelId: null, source: "server", plan: "free" };
  if (provider === "openai_compat") {
    return {
      key: process.env.OPENAI_COMPAT_API_KEY || "",
      baseUrl: envValue,
      modelId: process.env.OPENAI_COMPAT_MODEL || null,
      source: "server",
      plan,
    };
  }
  return { key: envValue, baseUrl: null, modelId: null, source: "server", plan };
}

/** Providers this user can call right now: their connected keys plus server keys. */
export async function availableProviders(
  user: UserDoc,
  kind?: ProviderKind,
): Promise<{ provider: ProviderId; source: "user" | "server" }[]> {
  const { apiKeys } = await collections();
  const own = await apiKeys
    .find({ userId: user._id, status: "connected" }, { projection: { provider: 1 } })
    .toArray();
  const out = new Map<ProviderId, "user" | "server">();
  for (const k of own) out.set(k.provider, "user");
  for (const p of serverConfiguredProviders()) if (!out.has(p)) out.set(p, "server");
  return [...out]
    .filter(([provider]) => isKind(provider, kind))
    .map(([provider, source]) => ({ provider, source }));
}

// ---------- Probing a provider (models, latency, rate limit) ----------

export type Probe =
  | {
      ok: true;
      /** Chat-capable models (what the model pickers offer). */
      models: string[];
      /** Everything the provider listed, for embedding / speech pickers. */
      allModels: string[];
      latencyMs: number;
      rateLimitRemaining: number | null;
    }
  | { ok: false; message: string; latencyMs: number; rateLimited: boolean };

async function request(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {}
  return { res, body: body as Record<string, unknown> | null };
}

function errorMessage(status: number, body: Record<string, unknown> | null): string {
  if (status === 401 || status === 403)
    return "The provider rejected this key. Check that it's copied in full.";
  if (status === 429) return "The provider is rate-limiting this key right now. Try again in a minute.";
  const err = (body?.error ?? body?.detail) as { message?: string } | string | undefined;
  const msg = typeof err === "string" ? err : err?.message;
  return msg ? `The provider said: ${msg}` : `The provider returned an error (${status}).`;
}

function rateLimitRemaining(res: Response): number | null {
  for (const [name, value] of res.headers) {
    if (name.includes("ratelimit") && name.includes("remaining") && name.includes("request")) {
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

type Row = Record<string, unknown>;
const rows = (body: Row | null, field: string) =>
  Array.isArray(body?.[field]) ? (body![field] as Row[]) : Array.isArray(body) ? (body as Row[]) : [];
const NON_CHAT =
  /embed|tts|whisper|dall-e|audio|realtime|transcribe|image|moderation|search|babbage|davinci|guard|ocr|voxtral/i;
const chatOnly = (ids: string[]) => ids.filter((id) => !NON_CHAT.test(id));

/**
 * One cheap call per provider (list models, or the smallest request the API has). Proves the key
 * works, measures latency and rate-limit headroom, and lists models. Keys live only in this request.
 */
export async function probeProvider(
  provider: ProviderId,
  creds: { key: string; baseUrl?: string | null; modelId?: string | null },
): Promise<Probe> {
  const { key } = creds;
  const started = Date.now();
  const fail = (status: number, body: Row | null): Probe => ({
    ok: false,
    message: errorMessage(status, body),
    latencyMs: Date.now() - started,
    rateLimited: status === 429,
  });
  const done = (res: Response, all: string[], chat = chatOnly(all)): Probe => ({
    ok: true,
    models: [...new Set(chat)].sort(),
    allModels: [...new Set(all)].sort(),
    latencyMs: Date.now() - started,
    rateLimitRemaining: rateLimitRemaining(res),
  });
  const bearer = { Authorization: `Bearer ${key}` };

  try {
    switch (provider) {
      case "mistral": {
        const { res, body } = await request("https://api.mistral.ai/v1/models", { headers: bearer });
        if (!res.ok) return fail(res.status, body);
        const list = rows(body, "data");
        const chat = list
          .filter((m) => (m.capabilities as Row | undefined)?.completion_chat !== false)
          .map((m) => String(m.id));
        return done(
          res,
          list.map((m) => String(m.id)),
          chatOnly(chat),
        );
      }
      case "gemini": {
        const { res, body } = await request(
          "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
          { headers: { "x-goog-api-key": key } },
        );
        // Gemini answers a bad key with 400 API_KEY_INVALID.
        if (!res.ok) return fail(res.status === 400 ? 401 : res.status, body);
        const list = rows(body, "models");
        const name = (m: Row) => String(m.name).replace(/^models\//, "");
        const chat = list
          .filter((m) => (m.supportedGenerationMethods as string[] | undefined)?.includes("generateContent"))
          .map(name);
        return done(res, list.map(name), chatOnly(chat));
      }
      case "groq": {
        const { res, body } = await request("https://api.groq.com/openai/v1/models", { headers: bearer });
        if (!res.ok) return fail(res.status, body);
        return done(
          res,
          rows(body, "data").map((m) => String(m.id)),
        );
      }
      case "openai": {
        const { res, body } = await request("https://api.openai.com/v1/models", { headers: bearer });
        if (!res.ok) return fail(res.status, body);
        const all = rows(body, "data").map((m) => String(m.id));
        return done(res, all, chatOnly(all.filter((id) => /^(gpt|o\d|chatgpt)/.test(id))));
      }
      case "anthropic": {
        const { res, body } = await request("https://api.anthropic.com/v1/models?limit=1000", {
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
        });
        if (!res.ok) return fail(res.status, body);
        return done(
          res,
          rows(body, "data").map((m) => String(m.id)),
        );
      }
      case "openrouter": {
        // /models is public, so validate the key on /key first.
        const check = await request("https://openrouter.ai/api/v1/key", { headers: bearer });
        if (!check.res.ok) return fail(check.res.status, check.body);
        const { body } = await request("https://openrouter.ai/api/v1/models");
        return done(
          check.res,
          rows(body, "data").map((m) => String(m.id)),
        );
      }
      case "ollama": {
        const { res, body } = await request(`${normaliseBaseUrl(creds.baseUrl)}/api/tags`);
        if (!res.ok) return fail(res.status, body);
        const all = rows(body, "models").map((m) => String(m.name));
        return done(
          res,
          all,
          all.filter((id) => !/embed/i.test(id)),
        );
      }
      case "openai_compat": {
        const { res, body } = await request(`${normaliseBaseUrl(creds.baseUrl)}/models`, {
          headers: key ? bearer : {},
        });
        if (!res.ok) return fail(res.status, body);
        const all = rows(body, "data").map((m) => String(m.id));
        if (creds.modelId && all.length && !all.includes(creds.modelId)) {
          return {
            ok: false,
            rateLimited: false,
            latencyMs: Date.now() - started,
            message: `The server doesn't list a model called "${creds.modelId}".`,
          };
        }
        return done(res, all.length ? all : creds.modelId ? [creds.modelId] : [], all.length ? all : []);
      }
      case "elevenlabs": {
        const { res, body } = await request("https://api.elevenlabs.io/v1/models", {
          headers: { "xi-api-key": key },
        });
        if (!res.ok) return fail(res.status, body);
        const all = rows(body, "models").map((m) => String(m.model_id));
        return done(res, all, []);
      }
      case "piper": {
        // Piper's HTTP server lists its installed voices.
        const { res, body } = await request(`${normaliseBaseUrl(creds.baseUrl)}/voices`);
        if (!res.ok) return fail(res.status, body);
        const voices = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [];
        return done(res, voices, []);
      }
      case "searxng": {
        const { res, body } = await request(`${normaliseBaseUrl(creds.baseUrl)}/search?q=lantern&format=json`);
        if (res.status === 403)
          return { ok: false, rateLimited: false, latencyMs: Date.now() - started, message: "SearXNG refused JSON. Turn on the JSON format in its settings.yml." };
        return res.ok ? done(res, [], []) : fail(res.status, body);
      }
      case "tavily": {
        const { res, body } = await request("https://api.tavily.com/search", {
          method: "POST",
          headers: { ...bearer, "Content-Type": "application/json" },
          body: JSON.stringify({ query: "Lantern study app", max_results: 1 }),
        });
        return res.ok ? done(res, [], []) : fail(res.status, body);
      }
      case "brave": {
        const { res, body } = await request(
          "https://api.search.brave.com/res/v1/web/search?q=lantern&count=1",
          { headers: { Accept: "application/json", "X-Subscription-Token": key } },
        );
        // Brave answers an invalid subscription token with 422 (our query itself is always valid).
        return res.ok ? done(res, [], []) : fail(res.status === 422 ? 401 : res.status, body);
      }
    }
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    const local = provider === "ollama" || provider === "openai_compat" || provider === "piper" || provider === "searxng";
    return {
      ok: false,
      rateLimited: false,
      latencyMs: Date.now() - started,
      message: local
        ? "Couldn't reach a server at that address. Is it running?"
        : timedOut
          ? "The provider took too long to answer."
          : "Couldn't reach the provider.",
    };
  }
}

// ---------- Model lists (cached) ----------

const modelCache = new Map<string, { at: number; models: string[]; allModels: string[] }>();
const MODEL_CACHE_MS = 10 * 60 * 1000;

export function forgetModels(userId: ObjectId, provider: ProviderId) {
  modelCache.delete(`${userId.toHexString()}:${provider}`);
}

export async function modelsFor(
  user: UserDoc,
  provider: ProviderId,
): Promise<{ ok: boolean; models: string[]; allModels: string[]; message?: string }> {
  const cacheKey = `${user._id.toHexString()}:${provider}`;
  const hit = modelCache.get(cacheKey);
  if (hit && Date.now() - hit.at < MODEL_CACHE_MS) return { ok: true, ...hit };
  const creds = await credentialsFor(user, provider);
  if (!creds) return { ok: false, models: [], allModels: [], message: "No key for this provider." };
  const p = await probeProvider(provider, creds);
  if (!p.ok) return { ok: false, models: [], allModels: [], message: p.message };
  modelCache.set(cacheKey, { at: Date.now(), models: p.models, allModels: p.allModels });
  return { ok: true, models: p.models, allModels: p.allModels };
}

/** Spec 15 free-first provider order for defaults. */
export const PROVIDER_ORDER: ProviderId[] = [
  "mistral",
  "gemini",
  "groq",
  "openrouter",
  "anthropic",
  "openai",
  "ollama",
  "openai_compat",
];

export function normaliseBaseUrl(raw: string | null | undefined): string {
  const url = new URL(raw || "http://localhost:11434");
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Base URL must be http(s).");
  return url.origin + url.pathname.replace(/\/+$/, "");
}

export function customBaseUrlsAllowed() {
  return env.allowCustomBaseUrls;
}
