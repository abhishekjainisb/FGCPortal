import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { OTP_LENGTH, OTP_TTL_MINUTES, OTP_MAX_ATTEMPTS, OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/constants";

// Hashed at rest with a server-side pepper so a DB dump alone doesn't hand
// out live codes. Not a substitute for real secret management — for a system
// this size a single env var is proportionate; rotate OTP_PEPPER to
// invalidate every outstanding code at once if it's ever suspected leaked.
const PEPPER = process.env.OTP_PEPPER || "dev-only-pepper-change-me";

function hashCode(email: string, code: string): string {
  return crypto.createHash("sha256").update(`${PEPPER}:${email.toLowerCase()}:${code}`).digest("hex");
}

function generateCode(): string {
  const max = 10 ** OTP_LENGTH;
  const n = crypto.randomInt(0, max);
  return n.toString().padStart(OTP_LENGTH, "0");
}

/**
 * Issues a fresh OTP for `email`, provided the last one for that email
 * wasn't issued within the resend cooldown. Returns the plaintext code
 * (caller is responsible for emailing it — this function never sends mail
 * itself, keeping "generate a code" and "deliver a code" separately testable).
 */
export async function issueOtp(email: string): Promise<{ code: string } | { cooldownSecondsLeft: number }> {
  const normalized = email.toLowerCase().trim();
  const recent = await prisma.loginOtp.findFirst({
    where: { email: normalized },
    orderBy: { createdAt: "desc" },
  });
  if (recent) {
    const elapsedMs = Date.now() - recent.createdAt.getTime();
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (elapsedMs < cooldownMs) {
      return { cooldownSecondsLeft: Math.ceil((cooldownMs - elapsedMs) / 1000) };
    }
  }

  const code = generateCode();
  await prisma.loginOtp.create({
    data: {
      email: normalized,
      codeHash: hashCode(normalized, code),
      expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
    },
  });
  return { code };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "expired" | "already_used" | "too_many_attempts" | "wrong_code" };

/**
 * Verifies `code` against the most recent unconsumed OTP for `email`.
 * Consumes the OTP row on success so it can't be replayed. Tracks attempts
 * per-row and locks the row out after OTP_MAX_ATTEMPTS wrong guesses, rather
 * than letting someone brute-force a 6-digit code with unlimited tries.
 */
export async function verifyOtp(email: string, code: string): Promise<VerifyResult> {
  const normalized = email.toLowerCase().trim();
  const otp = await prisma.loginOtp.findFirst({
    where: { email: normalized, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) return { ok: false, reason: "not_found" };
  if (otp.expiresAt < new Date()) return { ok: false, reason: "expired" };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: "too_many_attempts" };

  if (otp.codeHash !== hashCode(normalized, code)) {
    await prisma.loginOtp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    return { ok: false, reason: "wrong_code" };
  }

  await prisma.loginOtp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  return { ok: true };
}
