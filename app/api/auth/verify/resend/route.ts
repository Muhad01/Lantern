import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { issueToken } from "@/lib/server/tokens";
import { sendVerificationEmail } from "@/lib/server/email";

const RESEND_COOLDOWN_SECONDS = 60;

/** POST /api/auth/verify/resend: sends a fresh verification link (60 s cooldown, spec 01). */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  if (user.emailVerifiedAt) return json({ ok: true, alreadyVerified: true });

  const { users } = await collections();
  const cutoff = new Date(Date.now() - RESEND_COOLDOWN_SECONDS * 1000);
  // Atomic: only one request per cooldown window wins.
  const claimed = await users.findOneAndUpdate(
    { _id: user._id, $or: [{ verifyEmailSentAt: null }, { verifyEmailSentAt: { $lte: cutoff } }] },
    { $set: { verifyEmailSentAt: new Date() } },
  );
  if (!claimed) {
    const wait = Math.ceil(
      ((user.verifyEmailSentAt?.getTime() ?? 0) + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000,
    );
    throw new HttpError(429, "Please wait before sending another email.", { retryAfter: Math.max(wait, 1) });
  }

  const token = await issueToken(user._id, "verify");
  await sendVerificationEmail(user.email, user.fullName, token);
  return json({ ok: true, retryAfter: RESEND_COOLDOWN_SECONDS });
});
