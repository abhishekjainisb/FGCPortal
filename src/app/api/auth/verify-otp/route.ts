import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyOtp } from "@/lib/otp";
import { setCurrentUser } from "@/lib/session";

const REASON_MESSAGES: Record<string, string> = {
  not_found: "No code was requested for this email, or it's already been used. Request a new one.",
  expired: "That code has expired. Request a new one.",
  already_used: "That code has already been used. Request a new one.",
  too_many_attempts: "Too many wrong attempts. Request a new code.",
  wrong_code: "That code is incorrect.",
};

export async function POST(req: NextRequest) {
  const { email, code } = await req.json();
  if (!email || !code) {
    return NextResponse.json({ error: "Email and code are required." }, { status: 400 });
  }
  const normalized = String(email).toLowerCase().trim();

  const result = await verifyOtp(normalized, String(code).trim());
  if (!result.ok) {
    return NextResponse.json({ error: REASON_MESSAGES[result.reason] }, { status: 401 });
  }

  // Re-check the account itself at the moment of verification — it's the
  // authoritative gate, not just "code matched." Covers the edge case of a
  // user being deactivated in the seconds between requesting and entering
  // their code.
  const user = await prisma.user.findUnique({ where: { email: normalized } });
  if (!user || !user.active) {
    return NextResponse.json({ error: "This account is no longer active." }, { status: 403 });
  }

  await setCurrentUser(user.id);
  return NextResponse.json({ ok: true });
}
