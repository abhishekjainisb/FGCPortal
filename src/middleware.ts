import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/constants";

// Cheap edge-level gate: presence of the session cookie only. Full validity
// (user still active, role assignments, etc.) is checked server-side in
// each page/route via getCurrentUser() — middleware just keeps logged-out
// users off protected pages without an extra DB round trip on every request.
export function middleware(req: NextRequest) {
  const isLoggedIn = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const { pathname } = req.nextUrl;

  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/dev-login") ||
    pathname.startsWith("/api/auth/request-otp") ||
    pathname.startsWith("/api/auth/verify-otp") ||
    // Authenticates itself via a CRON_SECRET bearer token/query param
    // (Phase 2, spec Section 10) — there is no logged-in user on the other
    // end of a scheduler hitting this on a timer, so the session-cookie
    // gate doesn't apply here. The route itself still fails closed if
    // CRON_SECRET isn't set or the token doesn't match.
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon");

  if (!isLoggedIn && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
