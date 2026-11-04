import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { hashPassword } from "@/lib/server/crypto";
import { clientIp, handler, HttpError, json, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { consumeToken, peekToken } from "@/lib/server/tokens";
import { destroyAllSessions } from "@/lib/server/session";
import { passwordField } from "@/lib/server/auth-flows";

/** GET /api/auth/reset/confirm?token=…: lets the page say early if the link is no good. */
export async function GET(req: NextRequest) {
  await connection();
  const token = req.nextUrl.searchParams.get("token") || "";
  return json({ valid: token ? await peekToken(token, "reset") : false });
}

const Body = z.object({ token: z.string().min(1).max(200), password: passwordField(z) });

/** POST /api/auth/reset/confirm: sets the new password and signs out every other session. */
export const POST = handler(async (req) => {
  const { token, password } = await readJson(req, Body);
  await rateLimit(`reset-confirm:${clientIp(req)}`, 20, 15 * 60);

  const userId = await consumeToken(token, "reset");
  if (!userId)
    throw new HttpError(400, "This reset link has expired or was already used. Request a new one.");

  const { users } = await collections();
  // Opening the emailed link proves the inbox, so the email counts as verified too.
  await users.updateOne(
    { _id: userId },
    { $set: { passwordHash: await hashPassword(password), emailVerifiedAt: new Date() } },
  );
  await destroyAllSessions(userId);
  return json({ ok: true, redirect: "/signin?reset=1" });
});
