import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homeFor, userFromToken } from "@/lib/server/session";

// Pages anyone can open. Everything else needs a session.
const PUBLIC = new Set(["/", "/terms", "/privacy", "/offline", "/toolbox/diagnostics"]);
// Public read-only links (spec 05/07/09) carry their own access token.
const PUBLIC_PREFIXES = ["/replay/", "/share/", "/video/"];
// Auth pages: shown only when signed out.
const SIGNED_OUT_ONLY = new Set(["/signin", "/reset", "/reset/confirm", "/auth/callback"]);

/**
 * Routes each page request to where the user belongs (spec 01 flow):
 * signed out → /signin, unverified email → /verify, first login → /onboarding, otherwise the app.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  let user;
  try {
    user = await userFromToken(req.cookies.get(SESSION_COOKIE)?.value);
  } catch (err) {
    console.error("[proxy] session lookup failed", err);
    // Database down: let auth pages render (they show the status pill); bounce the rest.
    if (SIGNED_OUT_ONLY.has(pathname)) return NextResponse.next();
    return NextResponse.redirect(new URL("/signin?error=unavailable", req.url));
  }

  if (!user) {
    if (SIGNED_OUT_ONLY.has(pathname)) return NextResponse.next();
    const url = new URL("/signin", req.url);
    if (pathname !== "/verify" && pathname !== "/onboarding") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  const home = homeFor(user);
  if (SIGNED_OUT_ONLY.has(pathname)) return NextResponse.redirect(new URL(home, req.url));
  if (home === "/verify" && pathname !== "/verify") return NextResponse.redirect(new URL("/verify", req.url));
  if (home === "/onboarding" && pathname !== "/onboarding")
    return NextResponse.redirect(new URL("/onboarding", req.url));
  if (home === "/home" && (pathname === "/verify" || pathname === "/onboarding")) {
    return NextResponse.redirect(new URL("/home", req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Pages only: skip API routes, Next internals and files with an extension (sw.js, icons,
  // manifest). Note the doubled backslashes: this is a regex inside a JS string.
  matcher: ["/((?!api/|_next/static/|_next/image|.*\\.[a-zA-Z0-9]+$).*)"],
};
