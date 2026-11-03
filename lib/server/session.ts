import "server-only";
import { ObjectId } from "mongodb";
import { collections, type UserDoc } from "./db";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";
import { DEFAULT_LANGUAGE } from "@/lib/shared/languages";

export const SESSION_COOKIE = "lantern_session";
export const SESSION_DAYS = 30;
const LOCAL_USER_EMAIL = "local@lantern.self-host";

export function sessionCookieOptions(maxAgeSeconds = SESSION_DAYS * 24 * 60 * 60) {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/** Creates a session row and returns the raw token for the cookie. */
export async function createSession(userId: ObjectId): Promise<string> {
  const { sessions } = await collections();
  const token = randomToken();
  const now = new Date();
  await sessions.insertOne({
    _id: new ObjectId(),
    tokenHash: sha256(token),
    userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000),
  });
  return token;
}

export async function destroySession(token: string | undefined) {
  if (!token) return;
  const { sessions } = await collections();
  await sessions.deleteOne({ tokenHash: sha256(token) });
}

export async function destroyAllSessions(userId: ObjectId) {
  const { sessions } = await collections();
  await sessions.deleteMany({ userId });
}

/**
 * Resolves the signed-in user from a session token.
 * With AUTH_DISABLED=true every request is the single local user.
 */
export async function userFromToken(token: string | undefined): Promise<UserDoc | null> {
  if (env.authDisabled) return getOrCreateLocalUser();
  if (!token) return null;
  const { sessions, users } = await collections();
  const session = await sessions.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await users.findOne({ _id: session.userId });
  // Grace period over: finish the deletion the user asked for (spec 03), then treat as signed out.
  if (user?.deletionScheduledAt && user.deletionScheduledAt <= new Date()) {
    const { purgeUser } = await import("./export");
    await purgeUser(user._id);
    return null;
  }
  return user;
}

export function newUserDoc(fields: Partial<UserDoc> & Pick<UserDoc, "email" | "fullName">): UserDoc {
  return {
    _id: new ObjectId(),
    emailVerifiedAt: null,
    passwordHash: null,
    googleId: null,
    avatarUrl: null,
    language: DEFAULT_LANGUAGE,
    onboardingStep: "language",
    onboardingCompletedAt: null,
    tourCompletedAt: null,
    whiteboardTourCompletedAt: null,
    verifyEmailSentAt: null,
    createdAt: new Date(),
    ...fields,
  };
}

async function getOrCreateLocalUser(): Promise<UserDoc> {
  const { users } = await collections();
  const existing = await users.findOne({ email: LOCAL_USER_EMAIL });
  if (existing) return existing;
  const doc = newUserDoc({ email: LOCAL_USER_EMAIL, fullName: "You", emailVerifiedAt: new Date() });
  try {
    await users.insertOne(doc);
    return doc;
  } catch {
    // Created concurrently by another request.
    return (await users.findOne({ email: LOCAL_USER_EMAIL }))!;
  }
}

/** Where a signed-in user belongs right now (used by proxy.ts and the auth APIs). */
export function homeFor(user: UserDoc): string {
  if (user.passwordHash && !user.emailVerifiedAt) return "/verify";
  if (!user.onboardingCompletedAt) return "/onboarding";
  return "/home";
}
