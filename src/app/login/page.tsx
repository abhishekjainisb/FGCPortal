import { prisma } from "@/lib/prisma";
import OtpLogin from "./OtpLogin";
import LoginPicker from "./LoginPicker";

// Mirrors the server-side check in /api/dev-login/route.ts exactly — kept
// as two checks in two files (not one shared constant) only because one
// runs in a Server Component and the other in a Route Handler; the LOGIC
// must stay identical, so if you change one, change both.
const DEV_LOGIN_ENABLED = process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_LOGIN === "true";
const SHOW_DEV_LOGIN = DEV_LOGIN_ENABLED && process.env.SHOW_DEV_LOGIN !== "false";

export default async function LoginPage() {
  const options = SHOW_DEV_LOGIN
    ? (
        await prisma.user.findMany({
          where: { active: true },
          include: { memberships: { include: { org: { include: { campus: true } } } } },
          orderBy: [{ isSuperAdmin: "desc" }, { name: "asc" }],
        })
      ).map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        isSuperAdmin: u.isSuperAdmin,
        memberships: u.memberships.map((m) => ({
          org: m.org.name,
          campus: m.org.campus.name,
          position: m.position,
          isApprovalBody: m.org.approvalTierKey !== null,
        })),
      }))
    : [];

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-10">
        <h1 className="text-3xl font-semibold tracking-tight text-ink-900">ISB Club Budgets</h1>
        <p className="mt-2 text-ink-500">
          Sign in with your ISB email — we&apos;ll send a one-time code. Only emails a Super Admin or
          your FGC has already registered can sign in.
        </p>
      </div>

      <div className="mx-auto max-w-sm">
        <OtpLogin />
      </div>

      {SHOW_DEV_LOGIN && options.length > 0 && (
        <details className="mt-14">
          <summary className="cursor-pointer text-sm font-semibold text-ink-500 hover:text-ink-900">
            Dev quick sign-in (bypasses OTP — testing only, remove before go-live)
          </summary>
          <div className="mt-6">
            <LoginPicker users={options} />
          </div>
        </details>
      )}
    </div>
  );
}
