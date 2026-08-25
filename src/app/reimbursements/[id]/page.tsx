import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canApproveForOrg, canCloseReimbursement, canSubmitFor } from "@/lib/permissions";
import { currentPendingStep } from "@/lib/approvalChain";
import { getEventClaimPosition, getOrgBalances } from "@/lib/budgetLedger";
import { getSlaSetting, daysPendingAtCurrentStep } from "@/lib/sla";
import { fmtINR } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/categories";
import { Panel, PageHeader, Badge, Notice, CampusChip } from "@/components/ui";
import { reimbTone, reimbLabel } from "@/lib/status";
import ApprovalChainView from "@/components/ApprovalChainView";
import ApprovalStepActions from "@/components/ApprovalStepActions";
import CloseReimbursementButton from "@/components/CloseReimbursementButton";
import ReimbursementAttachments from "@/components/ReimbursementAttachments";
import { canAccessReimbursementAttachments } from "@/lib/attachmentAccess";

export default async function ReimbursementDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const r = await prisma.reimbursementRequest.findUnique({
    where: { id },
    include: {
      org: { include: { campus: true } },
      event: true,
      createdBy: true,
      closedBy: true,
      approvalSteps: { orderBy: { stepOrder: "asc" }, include: { actor: true, approverOrg: true } },
      attachments: { include: { uploadedBy: true }, orderBy: { uploadedAt: "asc" } },
    },
  });
  if (!r) notFound();

  const pending = currentPendingStep(r.approvalSteps);
  const canAct = pending && r.status === "PENDING_APPROVAL" && canApproveForOrg(v, pending.approverOrgId);
  const canClose = r.status === "APPROVED_AWAITING_PAYMENT" && canCloseReimbursement(v, r.event.campusId);
  // Scoped to this reimbursement's own org — for a multi-club event this is
  // that org's committed share, not the whole event's budget (Phase 2).
  const pos = await getEventClaimPosition(r.eventId, r.orgId);
  const orgBalance = await getOrgBalances(r.orgId);
  const canManageAttachments = canSubmitFor(v, r.orgId);
  const canViewAttachments = await canAccessReimbursementAttachments(v, r.id);
  const slaThresholdDays = await getSlaSetting("REIMBURSEMENT");
  const daysPending = r.status === "PENDING_APPROVAL" ? daysPendingAtCurrentStep(r.approvalSteps, r.createdAt) : null;
  const isOverdue = daysPending !== null && daysPending >= slaThresholdDays;

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-6 py-8">
      <Link href="/reimbursements" className="text-sm font-semibold text-accent-700 hover:underline">
        ← All claims
      </Link>

      <PageHeader
        title={fmtINR(r.amount)}
        subtitle={`${r.org.name} · filed by ${r.createdBy.name}`}
        action={<Badge tone={reimbTone[r.status]}>{reimbLabel[r.status]}</Badge>}
      />

      {r.status === "RETURNED_FOR_REVISION" && canSubmitFor(v, r.orgId) && (
        <Notice tone="warn" title="Returned for revision">
          An approver sent this back for changes.{" "}
          <Link href={`/reimbursements/${r.id}/edit`} className="font-bold underline">
            Update &amp; resubmit
          </Link>
        </Notice>
      )}

      <Panel title="Budget for this session">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
          <div>
            <dt className="text-ink-400">{r.event.isMultiClub ? `${r.org.name}'s committed share` : "Approved (reserved)"}</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(pos.approvedBudget)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">{r.event.isMultiClub ? `Claimed so far by ${r.org.name}` : "Claimed so far (all claims)"}</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(pos.claimed)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Remaining</dt>
            <dd className={`tabular mt-0.5 font-semibold ${pos.isOverrun ? "text-bad-700" : "text-ink-900"}`}>
              {fmtINR(Math.max(0, pos.approvedBudget - pos.claimed))}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-ink-500">
          This claim: <span className="tabular font-semibold text-ink-700">{fmtINR(r.amount)}</span> of the session&apos;s
          total approved budget.
        </p>
        <p className="mt-1 text-xs text-ink-500">
          {r.org.name}&apos;s overall available budget right now:{" "}
          <span className={`tabular font-semibold ${orgBalance.available < 0 ? "text-bad-700" : "text-ink-700"}`}>
            {fmtINR(orgBalance.available)}
          </span>
        </p>
      </Panel>

      {pos.isOverrun && (
        <Notice tone="warn" title={r.event.isMultiClub ? `${r.org.name} is over its committed share` : "This session is over its approved budget"}>
          {r.event.isMultiClub ? "Committed" : "Approved"} {fmtINR(pos.approvedBudget)}, claimed {fmtINR(pos.claimed)}
          {r.event.isMultiClub ? ` by ${r.org.name}` : " across all claims"} —{" "}
          <strong>over by {fmtINR(pos.overrun)}</strong>. Approving is still allowed; the overspend is recorded and
          shows in reports.
        </Notice>
      )}

      {isOverdue && pending && (
        <Notice tone="warn" title={`Pending ${daysPending} day${daysPending === 1 ? "" : "s"} at ${pending.approverOrg.name}`}>
          This is a soft reminder, not a block — {pending.approverOrg.name} can still approve, return, or reject any
          time. It&apos;s flagged because it&apos;s past the configured {slaThresholdDays}-day turnaround target
          (Settings → Turnaround reminder).
        </Notice>
      )}

      <Panel title="Expenditure">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
          <div>
            <dt className="text-ink-400">Session</dt>
            <dd className="mt-0.5">
              <Link href={`/events/${r.eventId}`} className="font-semibold text-accent-700 hover:underline">
                {r.event.sessionTitle}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="text-ink-400">Category</dt>
            <dd className="mt-0.5"><Badge>{CATEGORY_LABEL[r.expenseCategory]}</Badge></dd>
          </div>
          <div>
            <dt className="text-ink-400">Campus</dt>
            <dd className="mt-0.5"><CampusChip name={r.org.campus.name} /></dd>
          </div>
        </dl>
        <div className="mt-5 border-t border-line-soft pt-4">
          <div className="text-sm text-ink-400">Justification</div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{r.justification}</p>
        </div>
        <div className="mt-4">
          <div className="text-sm text-ink-400">Receipt</div>
          <a href={r.receiptLink} target="_blank" className="mt-0.5 block truncate text-sm font-semibold text-accent-700 hover:underline">
            {r.receiptLink}
          </a>
        </div>
      </Panel>

      {canViewAttachments && (
        <ReimbursementAttachments
          reimbursementId={r.id}
          canManage={canManageAttachments}
          attachments={r.attachments.map((a) => ({
            id: a.id,
            fileName: a.fileName,
            sizeBytes: a.sizeBytes,
            storage: a.storage,
            uploadedByName: a.uploadedBy.name,
          }))}
        />
      )}

      <Panel title="Payment details">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
          <div>
            <dt className="text-ink-400">Pay to</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {r.payeeType === "VENDOR" ? "Vendor — direct payment" : "Individual — reimbursement"}
            </dd>
          </div>
          <div>
            <dt className="text-ink-400">Account holder</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">{r.payeeName}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Method</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">{r.paymentMethod === "UPI" ? "UPI" : "Bank transfer"}</dd>
          </div>
          {r.paymentMethod === "UPI" ? (
            <div>
              <dt className="text-ink-400">UPI ID</dt>
              <dd className="tabular mt-0.5 font-semibold text-ink-900">{r.upiId}</dd>
            </div>
          ) : (
            <>
              <div>
                <dt className="text-ink-400">Account number</dt>
                <dd className="tabular mt-0.5 font-semibold text-ink-900">{r.accountNumber}</dd>
              </div>
              <div>
                <dt className="text-ink-400">IFSC</dt>
                <dd className="tabular mt-0.5 font-semibold text-ink-900">{r.ifscCode}</dd>
              </div>
              <div>
                <dt className="text-ink-400">Bank</dt>
                <dd className="mt-0.5 font-semibold text-ink-900">
                  {r.bankName}
                  {r.branchName ? ` — ${r.branchName}` : ""}
                </dd>
              </div>
            </>
          )}
        </dl>
      </Panel>

      <Panel title="Approval chain">
        <ApprovalChainView steps={r.approvalSteps} note="Every claim runs the full chain regardless of amount." />
      </Panel>

      {canAct && pending && <ApprovalStepActions stepId={pending.id} orgName={pending.approverOrg.name} />}
      {canClose && <CloseReimbursementButton reimbursementId={r.id} />}

      {r.status === "CLOSED" && (
        <Notice tone="good">
          Paid — marked by {r.closedBy?.name} on {r.closedAt?.toLocaleDateString("en-IN")}. The reserved amount moved
          into spend.
        </Notice>
      )}
    </div>
  );
}
