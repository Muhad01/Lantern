import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import { collections, type UserDoc } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { handler, HttpError, readJson } from "@/lib/server/http";
import { newUserDoc } from "@/lib/server/session";
import { OAUTH_COOKIE, signedInResponse } from "@/lib/server/auth-flows";

const Body = z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(200) });

interface GoogleClaims {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

const failed = () => new HttpError(400, "Google sign-in didn't complete. Please try again.");

/** POST /api/auth/google/callback: exchanges the code from /auth/callback for a Lantern session. */
export const POST = handler(async (req) => {
  if (!env.googleEnabled) throw new HttpError(400, "Google sign-in isn't set up on this server.");
  const { code, state } = await readJson(req, Body);

  let saved: { state: string; verifier: string; next: string | null };
  try {
    saved = JSON.parse(req.cookies.get(OAUTH_COOKIE)?.value || "");
  } catch {
    throw new HttpError(400, "This sign-in link expired. Please try again.");
  }
  const a = Buffer.from(saved.state || "");
  const b = Buffer.from(state);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw failed();

  // Exchange the code directly with Google over TLS; the ID token in this response is trusted
  // per OpenID Connect Core §3.1.3.7 (received straight from the token endpoint).
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: `${env.appUrl}/auth/callback`,
      grant_type: "authorization_code",
      code_verifier: saved.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new HttpError(504, "Google took too long to answer. Please try again.");
  });
  if (!tokenRes.ok) {
    console.error("[google] token exchange failed", tokenRes.status, await tokenRes.text().catch(() => ""));
    throw failed();
  }
  const { id_token } = (await tokenRes.json()) as { id_token?: string };
  const claims = decodeJwtPayload(id_token);
  if (
    !claims ||
    claims.aud !== env.googleClientId ||
    !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) ||
    claims.exp * 1000 < Date.now()
  ) {
    throw failed();
  }
  if (!claims.email || !claims.email_verified) {
    throw new HttpError(400, "Your Google account needs a verified email to sign in.");
  }

  const user = await findOrCreateGoogleUser(claims);
  const res = await signedInResponse(user, saved.next);
  res.cookies.set(OAUTH_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
});

function decodeJwtPayload(jwt: string | undefined): GoogleClaims | null {
  const part = jwt?.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

async function findOrCreateGoogleUser(claims: GoogleClaims): Promise<UserDoc> {
  const { users } = await collections();
  const email = claims.email!.toLowerCase();

  const byGoogle = await users.findOne({ googleId: claims.sub });
  if (byGoogle) return byGoogle;

  // Google verified this email, so it's safe to link an existing email/password account.
  const byEmail = await users.findOneAndUpdate(
    { email },
    { $set: { googleId: claims.sub, emailVerifiedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (byEmail) {
    if (!byEmail.avatarUrl && claims.picture) {
      await users.updateOne({ _id: byEmail._id }, { $set: { avatarUrl: claims.picture } });
    }
    return byEmail;
  }

  const doc = newUserDoc({
    email,
    fullName: claims.name || email.split("@")[0],
    googleId: claims.sub,
    avatarUrl: claims.picture ?? null,
    emailVerifiedAt: new Date(),
  });
  try {
    await users.insertOne(doc);
    return doc;
  } catch {
    const raced = await users.findOne({ $or: [{ googleId: claims.sub }, { email }] });
    if (raced) return raced;
    throw new HttpError(500, "Couldn't create your account. Please try again.");
  }
}
