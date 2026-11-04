import { connection, NextResponse, type NextRequest } from "next/server";
import { collections } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { consumeToken } from "@/lib/server/tokens";
import { createSession, homeFor, SESSION_COOKIE, sessionCookieOptions } from "@/lib/server/session";

/**
 * GET /api/auth/verify?token=…: the link in the verification email.
 * Marks the email verified, signs the browser in, and lands on Home (or onboarding for a new user).
 */
export async function GET(req: NextRequest) {
  await connection();
  const token = req.nextUrl.searchParams.get("token") || "";
  const userId = token ? await consumeToken(token, "verify") : null;
  if (!userId) return NextResponse.redirect(new URL("/verify?error=invalid", env.appUrl));

  const { users } = await collections();
  const user = await users.findOneAndUpdate(
    { _id: userId },
    { $set: { emailVerifiedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!user) return NextResponse.redirect(new URL("/verify?error=invalid", env.appUrl));

  const res = NextResponse.redirect(new URL(homeFor(user), env.appUrl));
  // The link may be opened in a different browser than the one that signed up.
  if (!req.cookies.get(SESSION_COOKIE)) {
    res.cookies.set(SESSION_COOKIE, await createSession(user._id), sessionCookieOptions());
  }
  return res;
}
