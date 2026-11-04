import { createHash } from "node:crypto";
import { connection, NextResponse, type NextRequest } from "next/server";
import { randomToken } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { isSafeNext, OAUTH_COOKIE } from "@/lib/server/auth-flows";

/**
 * GET /api/auth/google: starts the Google OAuth redirect flow (authorization code + PKCE).
 * Google sends the user back to /auth/callback, which finishes sign-in via POST /api/auth/google/callback.
 */
export async function GET(req: NextRequest) {
  await connection(); // fresh state + PKCE verifier per request; never prerendered
  if (!env.googleEnabled) {
    return NextResponse.redirect(new URL("/signin?error=google_unavailable", env.appUrl));
  }
  const next = req.nextUrl.searchParams.get("next");
  const state = randomToken();
  const verifier = randomToken();
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: `${env.appUrl}/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();

  const res = NextResponse.redirect(url);
  res.cookies.set(
    OAUTH_COOKIE,
    JSON.stringify({ state, verifier, next: next && isSafeNext(next) ? next : null }),
    {
      httpOnly: true,
      secure: env.isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 10 * 60,
    },
  );
  return res;
}
