import { z } from "zod";
import { collections } from "@/lib/server/db";
import { hashPassword } from "@/lib/server/crypto";
import { handler, HttpError, readJson, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { newUserDoc } from "@/lib/server/session";
import { issueToken } from "@/lib/server/tokens";
import { sendVerificationEmail } from "@/lib/server/email";
import { emailField, passwordField, signedInResponse } from "@/lib/server/auth-flows";
import { env } from "@/lib/server/env";

const Body = z.object({
  name: z.string().trim().min(1, "Tell us your name.").max(80, "That name is too long."),
  email: emailField(z),
  password: passwordField(z),
});

export const POST = handler(async (req) => {
  if (env.authDisabled) throw new HttpError(400, "Sign-up is turned off on this server.");
  const { name, email, password } = await readJson(req, Body);
  await rateLimit(`signup:${clientIp(req)}`, 10, 60 * 60);

  const { users } = await collections();
  const existing = await users.findOne({ email });
  if (existing) {
    throw new HttpError(
      409,
      existing.passwordHash
        ? "There's already an account with this email. Sign in instead."
        : "This email signs in with Google. Use Continue with Google.",
    );
  }

  const user = newUserDoc({
    email,
    fullName: name,
    passwordHash: await hashPassword(password),
    verifyEmailSentAt: new Date(),
  });
  try {
    await users.insertOne(user);
  } catch {
    throw new HttpError(409, "There's already an account with this email. Sign in instead.");
  }

  const token = await issueToken(user._id, "verify");
  await sendVerificationEmail(email, name, token).catch((err) => console.error("[email] verify", err));
  return signedInResponse(user);
});
