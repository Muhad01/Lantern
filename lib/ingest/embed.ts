import "server-only";
import path from "node:path";
import { embedMany } from "ai";
import { gate } from "@/lib/ai/queue";
import { createMistral } from "@ai-sdk/mistral";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { UserDoc } from "@/lib/server/db";
import { collections } from "@/lib/server/db";
import { credentialsFor, normaliseBaseUrl } from "@/lib/server/providers";
import { resolveSlot } from "@/lib/ai/router";
import { recordUsage } from "@/lib/ai/usage";
import type { ProviderId } from "@/lib/shared/providers";

export type Embedder = {
  /** Stored on every chunk; changing it means re-indexing (spec 06). */
  key: string;
  dims: number;
  docs: (texts: string[]) => Promise<number[][]>;
  query: (text: string) => Promise<number[]>;
};

// ---------- Local (Transformers.js, on the server, free) ----------

type Extractor = (
  texts: string[],
  opts: { pooling: "cls" | "mean"; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;
const local = new Map<string, Promise<Extractor>>();

function localModel(name: string): Promise<Extractor> {
  let p = local.get(name);
  if (!p) {
    p = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = process.env.MODELS_CACHE_DIR || path.join(process.cwd(), ".cache", "models");
      return (await pipeline("feature-extraction", name, { dtype: "q8" })) as unknown as Extractor;
    })();
    p.catch(() => local.delete(name));
    local.set(name, p);
  }
  return p;
}

function localEmbedder(name: string): Embedder {
  // bge uses CLS pooling and a query instruction; e5 uses mean pooling and passage:/query: prefixes.
  const e5 = /e5/i.test(name);
  const pooling = e5 ? "mean" : "cls";
  const run = async (texts: string[]) => {
    const model = await localModel(name);
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 32) {
      out.push(...(await model(texts.slice(i, i + 32), { pooling, normalize: true })).tolist());
    }
    return out;
  };
  return {
    key: `local:${name}`,
    dims: 384,
    docs: (texts) => run(texts.map((t) => (e5 ? `passage: ${t}` : t))),
    query: async (q) =>
      (await run([e5 ? `query: ${q}` : `Represent this sentence for searching relevant passages: ${q}`]))[0],
  };
}

// ---------- Provider embeddings ----------

async function providerEmbedder(user: UserDoc, provider: ProviderId, modelId: string): Promise<Embedder> {
  const creds = await credentialsFor(user, provider);
  if (!creds) throw new Error(`No ${provider} key for embeddings.`);
  const model =
    provider === "mistral"
      ? createMistral({ apiKey: creds.key }).embedding(modelId)
      : provider === "gemini"
        ? createGoogle({ apiKey: creds.key }).embedding(modelId)
        : provider === "openai"
          ? createOpenAI({ apiKey: creds.key }).embedding(modelId)
          : provider === "ollama"
            ? createOpenAICompatible({
                name: "ollama",
                baseURL: `${normaliseBaseUrl(creds.baseUrl)}/v1`,
              }).embeddingModel(modelId)
            : null;
  if (!model) throw new Error(`${provider} embeddings aren't supported.`);
  let dims = 0;
  const run = async (values: string[]) => {
    const out: number[][] = [];
    for (let i = 0; i < values.length; i += 64) {
      await gate(provider, creds.key, creds.plan);
      const r = await embedMany({ model, values: values.slice(i, i + 64), maxRetries: 3 });
      out.push(...r.embeddings);
      await recordUsage({
        user,
        provider,
        model: modelId,
        task: "embeddings",
        slot: "embeddings",
        inputTokens: r.usage?.tokens ?? 0,
        freeTier: creds.plan === "free",
      });
    }
    dims ||= out[0]?.length ?? 0;
    return out;
  };
  const embedder: Embedder = {
    key: `${provider}:${modelId}`,
    get dims() {
      return dims;
    },
    docs: run,
    query: async (q) => (await run([q]))[0],
  };
  return embedder;
}

/** The embedder for the user's embeddings slot (spec 03), defaulting to local bge-small-en. */
export async function embedderFor(user: UserDoc): Promise<Embedder> {
  const slot = await resolveSlot(user, "embeddings");
  if (!slot || slot.provider === "local" || slot.provider === "browser") {
    return localEmbedder(slot?.model ?? "Xenova/bge-small-en-v1.5");
  }
  return providerEmbedder(user, slot.provider as ProviderId, slot.model);
}

// ---------- Atlas Vector Search index ----------

const ensured = new Set<number>();

/**
 * Creates the Atlas Vector Search index for a vector size once (spec 06's pgvector HNSW index,
 * on MongoDB). Silently does nothing on clusters without Atlas Search; search then falls back
 * to scoring in the app.
 */
export async function ensureVectorIndex(dims: number) {
  if (!dims || ensured.has(dims)) return;
  ensured.add(dims);
  try {
    const { chunks } = await collections();
    const name = `chunks_v${dims}`;
    const existing = await chunks
      .listSearchIndexes(name)
      .toArray()
      .catch(() => []);
    if (existing.length) return;
    await chunks.createSearchIndex({
      name,
      type: "vectorSearch",
      definition: {
        fields: [
          { type: "vector", path: `v${dims}`, numDimensions: dims, similarity: "cosine" },
          { type: "filter", path: "userId" },
          { type: "filter", path: "model" },
          { type: "filter", path: "fileId" },
          { type: "filter", path: "subjectId" },
          { type: "filter", path: "page" },
        ],
      },
    });
  } catch (err) {
    console.warn(
      "[ingest] vector index not created (search falls back to in-app scoring):",
      err instanceof Error ? err.message : err,
    );
  }
}
