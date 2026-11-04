import { z } from "zod";
import { collections } from "@/lib/server/db";
import { dummyPasswordHash, verifyPassword } from "@/lib/server/crypto";
import { handler, HttpError, readJson, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { emailField, signedInResponse } from "@/lib/server/auth-flows";

const Body = z.object({
  email: emailField(z),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().max(500).optional(),
});

export const POST = handler(async (req) => {
  const { email, password, next } = await readJson(req, Body);
  await rateLimit(
    `signin:${email}`,
    10,
    15 * 60,
    "Too many sign-in attempts. Wait 15 minutes or reset your password.",
  );
  await rateLimit(`signin-ip:${clientIp(req)}`, 50, 15 * 60);

  const { users } = await collections();
  const user = await users.findOne({ email });
  // Same work and same message whether or not the account exists.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyPasswordHash()));
  if (!user || !user.passwordHash || !ok) {
    if (user && !user.passwordHash) {
      throw new HttpError(
        401,
        "This account signs in with Google. Use Continue with Google, or reset your password to add one.",
      );
    }
    throw new HttpError(401, "That email and password don't match.");
  }
  return signedInResponse(user, next);
});
