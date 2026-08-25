import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import {
  getViewer,
  submittableOrgIds,
  memberOrgIds,
  adminMemberships,
  visibleAdminCampusIds,
  canViewAdminArea,
} from "@/lib/permissions";
import { getBalancesForOrgs, getCampusPool } from "@/lib/budgetLedger";
import { fmtINR } from "@/lib/format";
import { Card, Panel, PageHeader, Badge, LinkButton, CampusChip, EmptyState } from "@/components/ui";
import BudgetBar from "@/components/BudgetBar";

export default async function Overview() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const myOrgIds = memberOrgIds(v);
  const canSubmitIds = submittableOrgIds(v);
  const admin = adminMemberships(v);

  const myOrgs = myOrgIds.length
    ? await prisma.organisation.findMany({ where: { id: { in: myOrgIds } }, include: { campus: true } })
    : [];
  const balances = await getBalancesForOrgs(myOrgIds);

  // Approval queue: steps assigned to any org I'm a member of.
  const queue = myOrgIds.length
    ? await prisma.approvalStep.findMany({
        where: { status: "PENDING", approverOrgId: { in: myOrgIds } },
        include: {
          approverOrg: true,
          event: { include: { leadOrg: true, campus: true } },
          reimbursement: { include: { org: true, event: true } },
        },
        orderBy: { createdAt: "asc" },
      })
    : [];
  // Only surface steps whose turn it actually is.
  const actionable = [];
  for (const s of queue) {
    const sibs = await prisma.approvalStep.findMany({
      where: s.eventId ? { eventId: s.eventId } : { reimbursementId: s.reimbursementId },
      orderBy: { stepOrder: "asc" },
    });
    const firstPending = sibs.find((x) => x.status === "PENDING");
    if (firstPending?.id === s.id) actionable.push(s);
  }

  // Co-owner invites awaiting a response from one of my orgs (Phase 2, spec
  // 5.5) — same "you need to click here" spirit as the approval queue below,
  // just a different kind of decision.
  const invites = canSubmitIds.length
    ? await prisma.eventCoOwner.findMany({
        where: {
          orgId: { in: canSubmitIds },
          acceptanceStatus: "PENDING",
          event: { status: "PENDING_COOWNER_ACCEPTANCE" },
        },
        include: { event: { include: { leadOrg: true } }, org: true },
        orderBy: { event: { createdAt: "asc" } },
      })
    : [];

  // Campus pools for FGC members.
  const fgcCampusIds = Array.from(new Set(admin.filter((m) => m.approvalTierKey === "FGC").map((m) => m.campusId)));
  const pools = await Promise.all(
    fgcCampusIds.map(async (cid) => {
      const c = await prisma.campus.findUnique({ where: { id: cid } });
      return { campus: c!, pool: await getCampusPool(cid) };
    })
  );

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <PageHeader
        title={`Hello, ${v.name.split(" ")[0]}`}
        subtitle={
          v.memberships.length === 0 && !v.isSuperAdmin
            ? "You're not in any organisation yet, so there's nothing here. An admin needs to add you to one."
            : "Everything waiting on you, and where your budgets stand."
        }
        action={
          canSubmitIds.length > 0 ? (
            <div className="flex gap-2">
              <LinkButton href="/events/new">New session</LinkButton>
              <LinkButton href="/reimbursements/new" variant="secondary">
                File a claim
              </LinkButton>
            </div>
          ) : undefined
        }
      />

      {pools.length > 0 && (
        <section className="mb-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">Campus pool</h2>
            <Link href="/admin/budgets" className="text-sm font-semibold text-accent-700 hover:underline">
              Allot budget →
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {pools.map(({ campus, pool }) => (
              <Card key={campus.id} className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <CampusChip name={campus.name} />
                  <span className="text-sm text-ink-400">
                    {pool.masterBudget > 0 ? Math.round((pool.allottedOut / pool.masterBudget) * 100) : 0}% allotted
                  </span>
                </div>
                <div className="tabular text-3xl font-semibold text-ink-900">{fmtINR(pool.pending)}</div>
                <div className="mt-1 text-sm text-ink-500">
                  still to allot, out of {fmtINR(pool.masterBudget)}
                </div>
                <div className="mt-4">
                  <BudgetBar
                    segments={[
                      { label: "Allotted to clubs", value: pool.allottedOut, color: "var(--color-brand-600)" },
                      { label: "Unallotted", value: Math.max(0, pool.pending), color: "var(--color-line)" },
                    ]}
                  />
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {invites.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
            Co-owner invites awaiting your response
          </h2>
          <div className="space-y-2">
            {invites.map((inv) => (
              <Link key={inv.id} href={`/events/${inv.eventId}`}>
                <Card className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-brand-600">
                  <div>
                    <div className="font-semibold text-ink-900">{inv.event.sessionTitle}</div>
                    <div className="text-sm text-ink-500">
                      {inv.event.leadOrg.name} invited {inv.org.name} to cover {inv.sharePercentage.toFixed(1)}% of the cost
                    </div>
                  </div>
                  <Badge tone="accent">Respond as {inv.org.name}</Badge>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      {actionable.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">Waiting on you</h2>
          <div className="space-y-2">
            {actionable.map((s) => {
              const isEvent = Boolean(s.eventId);
              const href = isEvent ? `/events/${s.eventId}` : `/reimbursements/${s.reimbursementId}`;
              const title = isEvent ? s.event!.sessionTitle : `${fmtINR(s.reimbursement!.amount)} claim`;
              const org = isEvent ? s.event!.leadOrg.name : s.reimbursement!.org.name;
              return (
                <Link key={s.id} href={href}>
                  <Card className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-brand-600">
                    <div>
                      <div className="font-semibold text-ink-900">{title}</div>
                      <div className="text-sm text-ink-500">
                        {isEvent ? "Event" : "Reimbursement"} · {org}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {isEvent && <span className="tabular text-sm font-semibold text-ink-700">{fmtINR(s.event!.estimatedTotalExpense)}</span>}
                      <Badge tone="warn">Your call, as {s.approverOrg.name}</Badge>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {myOrgs.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">Your organisations</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myOrgs.map((o) => {
              const b = balances[o.id];
              return (
                <Card key={o.id} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold leading-snug text-ink-900">{o.name}</div>
                    <CampusChip name={o.campus.name} />
                  </div>
                  <div className="tabular mt-4 text-2xl font-semibold text-ink-900">{fmtINR(b.available)}</div>
                  <div className="text-sm text-ink-500">available to commit</div>
                  <div className="mt-4">
                    <BudgetBar
                      segments={[
                        { label: "Spent", value: b.used, color: "var(--color-good-700)" },
                        { label: "Reserved", value: b.approved, color: "var(--color-warn-700)" },
                        { label: "Available", value: Math.max(0, b.available), color: "var(--color-line)" },
                      ]}
                    />
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
                    <div>
                      <dt className="text-ink-400">Allotted</dt>
                      <dd className="tabular font-semibold text-ink-900">{fmtINR(b.allotted)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-400">Reserved</dt>
                      <dd className="tabular font-semibold text-ink-900">{fmtINR(b.approved)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-400">Spent</dt>
                      <dd className="tabular font-semibold text-ink-900">{fmtINR(b.used)}</dd>
                    </div>
                  </dl>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {actionable.length === 0 && myOrgs.length === 0 && !canViewAdminArea(v) && (
        <Card>
          <EmptyState>Nothing to show yet.</EmptyState>
        </Card>
      )}
    </div>
  );
}
