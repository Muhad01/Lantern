import { connection } from "next/server";
import { getDb } from "@/lib/server/db";
import { json } from "@/lib/server/http";
import { serverConfiguredProviders } from "@/lib/server/providers";
import type { Health } from "@/lib/shared/me";

// Health is checked at most every 30 s per server instance so the status pill can't hammer anything.
let cached: { at: number; value: Health } | null = null;
const CACHE_MS = 30_000;

async function timed<T>(fn: () => Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    fn(),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

async function checkDatabase() {
  const started = Date.now();
  const db = await timed(getDb, 5000);
  await timed(() => db.command({ ping: 1 }), 3000);
  return { ok: true, detail: `MongoDB Atlas responded in ${Date.now() - started} ms` };
}

/** File storage lives in the same Atlas cluster (GridFS bucket `fs`). */
async function checkStorage() {
  const db = await timed(getDb, 5000);
  await timed(() => db.collection("fs.files").estimatedDocumentCount(), 3000);
  return { ok: true, detail: "GridFS bucket reachable" };
}

/** The default free-stack provider (Mistral) must be reachable; a 401 still proves it's up. */
async function checkAi() {
  const res = await fetch("https://api.mistral.ai/v1/models", {
    signal: AbortSignal.timeout(4000),
    cache: "no-store",
  });
  if (res.status >= 500) throw new Error(`status ${res.status}`);
  const server = serverConfiguredProviders();
  return { ok: true, detail: server.length ? `Server keys: ${server.join(", ")}` : "AI providers reachable" };
}

async function settle(fn: () => Promise<{ ok: boolean; detail: string }>, failDetail: string) {
  try {
    return await fn();
  } catch {
    return { ok: false, detail: failDetail };
  }
}

/** GET /api/health: drives the status pill on the sign-in page (spec 01). */
export async function GET() {
  await connection();
  if (cached && Date.now() - cached.at < CACHE_MS) return json(cached.value);

  const [database, storage, ai] = await Promise.all([
    settle(checkDatabase, "Database unreachable"),
    settle(checkStorage, "File storage unreachable"),
    settle(checkAi, "AI provider unreachable"),
  ]);
  const okCount = [database, storage, ai].filter((c) => c.ok).length;
  const value: Health = {
    status: okCount === 3 ? "ok" : database.ok ? "degraded" : "down",
    checks: { database, storage, ai },
    checkedAt: new Date().toISOString(),
  };
  cached = { at: Date.now(), value };
  return json(value, value.status === "down" ? 503 : 200);
}
