import { NextRequest, NextResponse } from "next/server";
import { setCurrentUser } from "@/lib/session";

/**
 * SECURITY: this route is a full OTP bypass — POST a userId, get their
 * session. `SHOW_DEV_LOGIN` in src/app/login/page.tsx only ever controlled
 * whether the *button* was rendered; this route itself had no server-side
 * check at all, so hiding the button did nothing to stop a direct POST
 * request from authenticating as any user, in any environment, including
 * production. Fixed here: the route now refuses to run at all unless
 * explicitly enabled. Found and fixed while preparing this build for its
 * first real deployment — not caught earlier because every prior test
 * environment had it enabled by necessity.
 *
 * Safe-by-default: enabled automatically under `next dev` (NODE_ENV !=
 * production), off by default anywhere NODE_ENV=production (Vercel always
 * sets this) unless ENABLE_DEV_LOGIN=true is explicitly set — e.g. for a
 * staging deployment that doesn't have real OTP email wired up yet. Never
 * set ENABLE_DEV_LOGIN=true on a production deployment with real user data.
 */
export async function POST(req: NextRequest) {
  const enabled = process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_LOGIN === "true";
  if (!enabled) {
    return NextResponse.json({ error: "Dev login is disabled in this environment." }, { status: 404 });
  }

  const { userId } = await req.json();
  if (!userId) return NextResponse.json({ error: "userId required" }, { status: 400 });
  await setCurrentUser(userId);
  return NextResponse.json({ ok: true });
}
