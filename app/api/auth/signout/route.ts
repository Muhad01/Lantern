import { NextResponse } from "next/server";
import { assertSameOrigin, handler } from "@/lib/server/http";
import { destroySession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/server/session";

export const POST = handler(async (req) => {
  assertSameOrigin(req);
  await destroySession(req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ redirect: "/signin" });
  res.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
  return res;
});
