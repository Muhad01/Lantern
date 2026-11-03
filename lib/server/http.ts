import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { unstable_rethrow } from "next/navigation";
import type { ZodType } from "zod";
import type { UserDoc } from "./db";
import { env } from "./env";
import { SESSION_COOKIE, userFromToken } from "./session";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function json(data: unknown, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

/**
 * Wraps a route handler: turns HttpError into a JSON error and hides unexpected errors
 * behind a friendly message (spec 01: never show raw errors).
 */
export function handler<C>(fn: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      // Let Next.js internals (prerender bail-outs, notFound, redirect) through untouched.
      unstable_rethrow(err);
      if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
      console.error(`[api] ${req.method} ${req.nextUrl.pathname}`, err);
      return json({ error: "Something went wrong on our side. Please try again." }, 500);
    }
  };
}

/**
 * CSRF guard for state-changing requests. Session cookies are SameSite=Lax, and on top of
 * that the Origin header must match this app.
 */
export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients; the cookie is SameSite=Lax anyway
  const allowed = new Set([new URL(env.appUrl).origin, req.nextUrl.origin]);
  if (!allowed.has(origin)) throw new HttpError(403, "Request blocked.");
}

export async function readJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  assertSameOrigin(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Invalid request body.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new HttpError(400, first?.message || "Invalid request.");
  }
  return parsed.data;
}

export async function currentUser(req: NextRequest): Promise<UserDoc | null> {
  return userFromToken(req.cookies.get(SESSION_COOKIE)?.value);
}

export async function requireUser(req: NextRequest): Promise<UserDoc> {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Please sign in.");
  return user;
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
  );
}
