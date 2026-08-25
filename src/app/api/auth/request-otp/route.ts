import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { issueOtp } from "@/lib/otp";
import { sendMail, isAllowedEmailDomain } from "@/lib/mailer";
import { OTP_TTL_MINUTES } from "@/lib/constants";

// Dev/demo convenience only — echoes the OTP in the JSON response so this
// can be tested end to end without a real inbox. Defaults ON only because
// there's no email provider configured yet in this environment; flip to
// "false" (or unset, and require RESEND_API_KEY) before any real deployment.
// See src/lib/mailer.ts for the full explanation.
const DEBUG_ECHO = process.env.OTP_DEBUG_ECHO !== "false";

export async function POST(req: NextRequest) {
  const { email } = await req.json();
  if (!email || typeof email !== "string") {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }
  const normalized = email.toLowerCase().trim();

  if (!isAllowedEmailDomain(normalized)) {
    return NextResponse.json({ error: "That email domain isn't recognized." }, { status: 400 });
  }

  // Look up fresh, not cached — reject before sending anything if the
  // account doesn't exist or has been deactivated. Unlike a public consumer
  // product, there's no reason to hide "this email isn't registered" here:
  // registration itself is admin-gated (only Super Admin/FGC can create a
  // User row), so this isn't a signup form an attacker can use to enumerate
  // real ISB students — it only confirms what an FGC member already granted.
  const user = await prisma.user.findUnique({ where: { email: normalized } });
  if (!user) {
    return NextResponse.json(
      { error: "This email isn't registered. Ask your FGC or Super Admin to add you." },
      { status: 404 }
    );
  }
  if (!user.active) {
    return NextResponse.json(
      { error: "This account has been deactivated. Contact your FGC or Super Admin." },
      { status: 403 }
    );
  }

  const result = await issueOtp(normalized);
  if ("cooldownSecondsLeft" in result) {
    return NextResponse.json(
      { error: `Please wait ${result.cooldownSecondsLeft}s before requesting another code.` },
      { status: 429 }
    );
  }

  const mail = await sendMail({
    to: normalized,
    subject: "Your ISB Club Budgets sign-in code",
    text: `Your sign-in code is ${result.code}. It expires in ${OTP_TTL_MINUTES} minutes. If you didn't request this, ignore this email.`,
  });

  return NextResponse.json({
    ok: true,
    devMode: mail.devMode,
    // Only present when DEBUG_ECHO is on AND we're actually in dev mode
    // (no real provider configured) — never echoed once a real send succeeds.
    debugCode: DEBUG_ECHO && mail.devMode ? result.code : undefined,
  });
}
