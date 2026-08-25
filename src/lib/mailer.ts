/**
 * EMAIL SEND STAND-IN.
 *
 * Same spirit as the dev-mode note in src/lib/session.ts: there was no
 * confirmed transactional-email provider or sender domain for ISB at build
 * time, so this couldn't be wired to a real inbox inside that build
 * session. What's here is a single choke point (`sendMail`) that every
 * caller goes through, so swapping in a real provider is a one-file change.
 *
 * DEV MODE (default, no RESEND_API_KEY or SENDGRID_API_KEY set): the
 * "email" is written to the server console instead of sent. For
 * local/demo use where there's no real inbox to check, the OTP is also
 * echoed back in the API response — see OTP_DEBUG_ECHO in the auth
 * routes. That echo is explicitly insecure and MUST be removed (or gated
 * fully off) before any real deployment; it's fine for local development
 * because whoever can read the HTTP response already controls the
 * browser session requesting the code.
 *
 * TWO REAL-SEND OPTIONS, because they have a real practical difference:
 *
 *   - RESEND_API_KEY (https://resend.com) — requires verifying a domain
 *     you control DNS for. Better deliverability once set up, but a hard
 *     requirement: without a verified domain, Resend will only deliver to
 *     the email address the account itself was signed up with — every
 *     other recipient silently fails.
 *   - SENDGRID_API_KEY + SENDGRID_VERIFIED_SENDER (https://sendgrid.com)
 *     — SendGrid's "Single Sender Verification" lets you verify one email
 *     address you already own (click a confirmation link — no DNS, no
 *     domain purchase) and send to ANY recipient from it. SendGrid's own
 *     docs call this "recommended for testing, not large-scale
 *     production" since it skips SPF/DKIM domain authentication, but for
 *     a small internal tool (dozens of users, not thousands) it's a
 *     legitimate, common way to get unblocked without buying a domain.
 *     Upgrade to Domain Authentication in SendGrid later without any code
 *     change here — just add the DNS records SendGrid gives you.
 *
 * If both are set, Resend wins (better deliverability once a domain is in
 * place). Swapping providers again later (SES, Workspace SMTP) means
 * adding one more branch below — nothing else in the app changes.
 */
export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export async function sendMail(msg: MailMessage): Promise<{ delivered: boolean; devMode: boolean }> {
  const resendKey = process.env.RESEND_API_KEY;
  const sendgridKey = process.env.SENDGRID_API_KEY;

  if (!resendKey && !sendgridKey) {
    console.log(`\n[DEV MAIL] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
    return { delivered: false, devMode: true };
  }

  if (resendKey) {
    const from = process.env.MAIL_FROM || "ISB Club Budgets <onboarding@resend.dev>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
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

  // SendGrid path — SENDGRID_VERIFIED_SENDER must be the exact address you
  // ran Single Sender Verification on in the SendGrid dashboard; sending
  // "from" any other address will be rejected.
  const sender = process.env.SENDGRID_VERIFIED_SENDER;
  if (!sender) {
    console.error("[MAIL] SENDGRID_API_KEY is set but SENDGRID_VERIFIED_SENDER is missing — cannot send.");
    return { delivered: false, devMode: false };
  }
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sendgridKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: msg.to }] }],
      from: { email: sender, name: "ISB Club Budgets" },
      subject: msg.subject,
      content: [{ type: "text/plain", value: msg.text }],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[MAIL] SendGrid send failed (${res.status}): ${body}`);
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