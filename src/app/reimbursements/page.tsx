import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, memberOrgIds, submittableOrgIds, visibleAdminCampusIds, canViewAdminArea } from "@/lib/permissions";
import { Card, PageHeader, LinkButton, EmptyState } from "@/components/ui";
import ReimbursementsTable from "@/components/ReimbursementsTable";

export default async function ReimbursementsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const myOrgIds = memberOrgIds(v);
  const adminCampusIds = visibleAdminCampusIds(v);
  const where = v.isSuperAdmin
    ? {}
    : canViewAdminArea(v)
      ? { OR: [{ org: { campusId: { in: adminCampusIds } } }, { orgId: { in: myOrgIds } }] }
      : { orgId: { in: myOrgIds } };

  const rows = await prisma.reimbursementRequest.findMany({
    where,
    include: {
      org: { include: { campus: true } },
      event: true,
      createdBy: true,
      approvalSteps: { orderBy: { stepOrder: "asc" }, include: { approverOrg: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Reimbursement"
        subtitle="Claims against approved sessions. Every claim goes through FGC → ASA → CAPD regardless of amount."
        action={submittableOrgIds(v).length > 0 ? <LinkButton href="/reimbursements/new">New claim</LinkButton> : undefined}
      />
      <Card>
        {rows.length === 0 ? (
          <EmptyState>No claims yet.</EmptyState>
        ) : (
          <ReimbursementsTable
            rows={rows.map((r) => ({
              id: r.id,
              sessionTitle: r.event.sessionTitle,
              orgName: r.org.name,
              campusName: r.org.campus.name,
              createdByName: r.createdBy.name,
              expenseCategory: r.expenseCategory,
              amount: r.amount,
              status: r.status,
              justification: r.justification,
              receiptLink: r.receiptLink,
              payeeType: r.payeeType,
              paymentMethod: r.paymentMethod,
              payeeName: r.payeeName,
              upiId: r.upiId,
              accountNumber: r.accountNumber,
              ifscCode: r.ifscCode,
              bankName: r.bankName,
              branchName: r.branchName,
              approvalSteps: r.approvalSteps.map((s) => ({
                approverOrgName: s.approverOrg.name,
                status: s.status,
              })),
            }))}
          />
        )}
      </Card>
    </div>
  );
}
