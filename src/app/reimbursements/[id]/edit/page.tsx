import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canSubmitFor } from "@/lib/permissions";
import { getEventClaimPosition } from "@/lib/budgetLedger";
import { PageHeader, Card, Notice } from "@/components/ui";
import NewReimbursementForm from "../../new/NewReimbursementForm";

export default async function EditReimbursementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const r = await prisma.reimbursementRequest.findUnique({
    where: { id },
    include: { event: { include: { leadOrg: true } }, org: true },
  });
  if (!r) notFound();

  if (r.status !== "RETURNED_FOR_REVISION") {
    return (
      <div className="mx-auto max-w-3xl px-6 py-8">
        <Card className="p-6">
          <Notice tone="warn">This claim isn&apos;t awaiting revision, so there&apos;s nothing to edit.</Notice>
        </Card>
      </div>
    );
  }
  if (!canSubmitFor(v, r.orgId)) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-8">
        <Card className="p-6">
          <Notice tone="bad">You don&apos;t have permission to edit this claim.</Notice>
        </Card>
      </div>
    );
  }

  const pos = await getEventClaimPosition(r.eventId, r.orgId);
  const bands = await prisma.approvalChainConfig.findMany({
    where: { requestType: "REIMBURSEMENT", active: true },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <PageHeader
        title="Update & resubmit claim"
        subtitle="This was returned for revision. Fix the details below and resubmit — it will go through the full approval chain again."
      />
      <NewReimbursementForm
        mode="edit"
        reimbursementId={r.id}
        events={[
          {
            id: r.eventId,
            title: r.event.sessionTitle,
            isMultiClub: r.event.isMultiClub,
            orgOptions: [{ orgId: r.orgId, orgName: r.org.name, approvedBudget: pos.approvedBudget, claimedSoFar: pos.claimed }],
          },
        ]}
        initialEventId={r.eventId}
        bands={bands.map((b) => ({ min: b.thresholdMin, max: b.thresholdMax, tiers: b.steps.map((s) => s.approverTierKey) }))}
        initial={{
          expenseCategory: r.expenseCategory,
          amount: String(r.amount),
          justification: r.justification,
          receiptLink: r.receiptLink,
          payeeType: r.payeeType,
          paymentMethod: r.paymentMethod,
          payeeName: r.payeeName,
          upiId: r.upiId ?? "",
          accountNumber: r.accountNumber ?? "",
          ifscCode: r.ifscCode ?? "",
          bankName: r.bankName ?? "",
          branchName: r.branchName ?? "",
        }}
      />
    </div>
  );
}
