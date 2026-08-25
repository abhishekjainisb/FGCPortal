import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { createApprovalSteps } from "@/lib/approvalChain";
import { writeAudit } from "@/lib/audit";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const r = await prisma.reimbursementRequest.findUnique({ where: { id }, include: { event: true } });
  if (!r) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (r.status !== "RETURNED_FOR_REVISION") {
    return NextResponse.json({ error: "Only a claim that's been returned for revision can be edited." }, { status: 400 });
  }
  if (!canSubmitFor(v, r.orgId)) {
    return NextResponse.json({ error: "You can't edit this claim." }, { status: 403 });
  }

  const b = await req.json();
  const amount = b.amount ? Number(b.amount) : r.amount;
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.approvalStep.deleteMany({ where: { reimbursementId: id } });
    await tx.reimbursementRequest.update({
      where: { id },
      data: {
        payeeName: b.payeeName ?? r.payeeName,
        upiId: b.upiId ?? r.upiId,
        accountNumber: b.accountNumber ?? r.accountNumber,
        ifscCode: b.ifscCode ?? r.ifscCode,
        bankName: b.bankName ?? r.bankName,
        branchName: b.branchName ?? r.branchName,
        expenseCategory: b.expenseCategory ?? r.expenseCategory,
        justification: b.justification ?? r.justification,
        receiptLink: b.receiptLink ?? r.receiptLink,
        amount,
        status: "PENDING_APPROVAL",
      },
    });
  });
  await createApprovalSteps({
    requestType: "REIMBURSEMENT",
    amount,
    campusId: r.event.campusId,
    requestingOrgId: r.orgId,
    reimbursementId: id,
  });

  await writeAudit({
    actorId: v.userId,
    action: "REIMBURSEMENT_RESUBMITTED",
    entityType: "ReimbursementRequest",
    entityId: id,
    after: { amount },
  });
  return NextResponse.json({ ok: true });
}
