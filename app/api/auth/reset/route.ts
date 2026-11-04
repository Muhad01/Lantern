import { z } from "zod";
import { collections } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { clientIp, handler, HttpError, json, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { issueToken } from "@/lib/server/tokens";
import { sendPasswordResetEmail } from "@/lib/server/email";
import { emailField } from "@/lib/server/auth-flows";

const Body = z.object({ email: emailField(z) });

/**
 * POST /api/auth/reset: emails a reset link. Always answers the same way, even for unknown
 * emails, so it can't be used to discover accounts (spec 01).
 */
export const POST = handler(async (req) => {
  if (env.authDisabled) throw new HttpError(400, "Passwords are turned off on this server.");
  const { email } = await readJson(req, Body);
  await rateLimit(`reset-ip:${clientIp(req)}`, 20, 60 * 60);

  try {
    await rateLimit(`reset:${email}`, 3, 60 * 60);
    const { users } = await collections();
    const user = await users.findOne({ email });
    if (user) {
      const token = await issueToken(user._id, "reset");
      await sendPasswordResetEmail(email, token);
    }
  } catch (err) {
    // Swallow per-email limits and send failures so the response never reveals anything.
    if (!(err instanceof HttpError)) console.error("[reset]", err);
  }
  return json({ ok: true });
});
