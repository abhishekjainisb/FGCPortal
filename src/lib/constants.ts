// Kept dependency-free (no Prisma import) so it can be safely imported from
// middleware.ts, which runs on the Edge runtime and cannot load the Prisma
// client (Node.js-only APIs like setImmediate aren't available there).
export const SESSION_COOKIE_NAME = "isb_dev_user_id";

// OTP login (added post-Phase-1)
export const OTP_LENGTH = 6;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
// Minimum gap between two OTP requests for the same email, to keep someone
// from hammering the mail-send endpoint (and, once real email is wired up,
// running up a sending bill or getting the domain flagged as spammy).
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
