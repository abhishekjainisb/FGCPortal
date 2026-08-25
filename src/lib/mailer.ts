/**
 * EMAIL SEND STAND-IN.
 *
 * Same spirit as the dev-mode note in src/lib/session.ts: there is no
 * confirmed transactional-email provider or sender domain for ISB yet, so
 * this cannot be wired to a real inbox inside this build session. What's
 * here is a single choke point (`sendMail`) that every caller goes through,
 * so swapping in a real provider later is a one-file change.
 *
 * DEV MODE (default, no RESEND_API_KEY set): the "email" is written to the
 * server console instead of sent. For local/demo use where there's no real
 * inbox to check, the OTP is also echoed back in the API response — see
 * OTP_DEBUG_ECHO in the auth routes. That echo is explicitly insecure and
 * MUST be removed (or gated fully off) before any real deployment; it's
 * fine for local development because whoever can read the HTTP response
 * already controls the browser session requesting the code.
 *
 * REAL SEND: set RESEND_API_KEY (https://resend.com) and MAIL_FROM in .env.
 * Swapping providers (SES, Workspace SMTP, SendGrid) means replacing the
 * body of the `if (apiKey)` branch below — nothing else in the app needs to
 * change.
 */
export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export async function sendMail(msg: MailMessage): Promise<{ delivered: boolean; devMode: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.log(`\n[DEV MAIL] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
    return { delivered: false, devMode: true };
  }

  const from = process.env.MAIL_FROM || "ISB Club Budgets <onboarding@resend.dev>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[MAIL] Resend send failed (${res.status}): ${body}`);
    return { delivered: false, devMode: false };
  }
  return { delivered: true, devMode: false };
}

/** Restricts which email domains may even be registered/sent an OTP, if configured. */
export function isAllowedEmailDomain(email: string): boolean {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS;
  if (!raw) return true; // not configured => no restriction (confirm ISB's domain(s) before go-live)
  const domains = raw.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  const domain = email.slice(at + 1).toLowerCase();
  return domains.includes(domain);
}
