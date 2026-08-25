import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canViewAdminArea, visibleAdminCampusIds } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { Panel, Badge } from "@/components/ui";
import Reports, { type Payout, type EventRow, type Kpis } from "@/components/Reports";

const MONTH_ABBR = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default async function ReportsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v || !canViewAdminArea(v)) redirect("/");

  // Campus scoping is absolute: an admin only ever sees their own campus.
  const campusIds = visibleAdminCampusIds(v);
  const orgFilter = v.isSuperAdmin ? {} : { campusId: { in: campusIds } };

  const paid = await prisma.reimbursementRequest.findMany({
    where: { status: "CLOSED", org: orgFilter },
    include: { org: { include: { campus: true } }, event: true },
  });

  const payouts: Payout[] = paid.map((r) => {
    const d = r.closedAt ?? r.createdAt;
    return {
      eventId: r.eventId,
      eventTitle: r.event.sessionTitle,
      org: r.org.name,
      campus: r.org.campus.name,
      category: r.expenseCategory,
      month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      monthLabel: MONTH_ABBR[d.getMonth()],
      amount: r.amount,
    };
  });

  const evs = await prisma.event.findMany({
    where: v.isSuperAdmin ? {} : { campusId: { in: campusIds } },
    include: { leadOrg: { include: { campus: true } }, reimbursementRequests: true },
    orderBy: { createdAt: "desc" },
  });
  const events: EventRow[] = evs.map((e) => ({
    id: e.id,
    title: e.sessionTitle,
    org: e.leadOrg.name,
    campus: e.leadOrg.campus.name,
    expectedStudents: e.expectedStudents,
    mode: e.mode,
    speakerClass: e.speakerClass,
    budget: e.estimatedTotalExpense,
    spent: e.reimbursementRequests.filter((r) => r.status === "CLOSED").reduce((s, r) => s + r.amount, 0),
    status: e.status,
  }));

  const pendingAgg = await prisma.reimbursementRequest.aggregate({
    where: { status: { in: ["PENDING_APPROVAL", "APPROVED_AWAITING_PAYMENT"] }, org: orgFilter },
    _sum: { amount: true },
    _count: true,
  });
  const allottedAgg = await prisma.budgetLedgerEntry.aggregate({
    where: { type: "ALLOTTED", org: orgFilter },
    _sum: { amount: true },
  });

  const kpis: Kpis = {
    totalSpent: payouts.reduce((s, p) => s + p.amount, 0),
    eventCount: events.length,
    pendingClaims: pendingAgg._sum.amount ?? 0,
    pendingClaimCount: pendingAgg._count,
    allotted: allottedAgg._sum.amount ?? 0,
  };

  const campuses = await prisma.campus.findMany({
    where: v.isSuperAdmin ? {} : { id: { in: campusIds } },
    orderBy: { name: "asc" },
  });

  // Export history — both the on-demand button and the scheduled monthly
  // job (spec Section 10) write an ExportSnapshot row, so admins have one
  // place to confirm the recurring export is actually firing rather than
  // trusting a cron job silently.
  const exportHistory = await prisma.exportSnapshot.findMany({
    include: { triggeredByUser: true },
    orderBy: { timestamp: "desc" },
    take: 12,
  });

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Reports"
        subtitle={
          v.isSuperAdmin ? "Across both campuses." : `${campuses.map((c) => c.name).join(", ")} only — campuses are reported separately.`
        }
        action={
          <a href="/api/admin/export" className="inline-flex items-center rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-paper">
            Export to Excel
          </a>
        }
      />
      <Reports payouts={payouts} events={events} kpis={kpis} campuses={campuses.map((c) => c.name)} />

      <div className="mt-8">
        <Panel title="Export history">
          <p className="mb-4 -mt-1 text-sm text-ink-500">
            Every on-demand and scheduled export (spec Section 10) writes a row here. If the monthly job stops
            appearing, the scheduler calling <code>/api/cron/monthly-export</code> has stopped firing — see the
            README for the two ways to wire it up.
          </p>
          {exportHistory.length === 0 ? (
            <p className="text-sm text-ink-400">No exports yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {exportHistory.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-md border border-line px-3 py-2 text-sm">
                  <span>
                    <Badge tone={s.triggeredBy === "SCHEDULED" ? "accent" : "neutral"}>{s.triggeredBy.toLowerCase()}</Badge>{" "}
                    <span className="ml-2 text-ink-500">
                      {s.triggeredByUser ? `by ${s.triggeredByUser.name}` : "by scheduler"}
                    </span>
                  </span>
                  <span className="tabular text-ink-400">{s.timestamp.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
