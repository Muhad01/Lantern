import "server-only";
import { NextResponse } from "next/server";
import type { UserDoc } from "./db";
import { createSession, homeFor, SESSION_COOKIE, sessionCookieOptions } from "./session";

/** Starts a session for `user` and responds with where the browser should go next. */
export async function signedInResponse(user: UserDoc, next?: string | null) {
  const token = await createSession(user._id);
  const destination = homeFor(user);
  // Honour ?next= only for a fully set-up user, and only for same-site paths.
  const redirect = destination === "/home" && next && isSafeNext(next) ? next : destination;
  const res = NextResponse.json({ redirect });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return res;
}

/** Short-lived cookie holding OAuth state + PKCE verifier between /api/auth/google and /auth/callback. */
export const OAUTH_COOKIE = "lantern_oauth";

export function isSafeNext(next: string) {
  return (
    next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") && !next.startsWith("/api/")
  );
}

export const emailField = (z: typeof import("zod").z) =>
  z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email({ message: "Enter a valid email address." }));

export const passwordField = (z: typeof import("zod").z) =>
  z.string().min(8, "Use at least 8 characters for your password.").max(200, "That password is too long.");
