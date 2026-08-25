import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canApproveForOrg } from "@/lib/permissions";
import { currentPendingStep, isChainFullyApproved } from "@/lib/approvalChain";
import { reserveForParticipants } from "@/lib/budgetLedger";
import { getEventParticipants } from "@/lib/eventParticipants";
import { writeAudit } from "@/lib/audit";

type Decision = "APPROVE" | "REJECT" | "RETURN";

export async function POST(req: NextRequest, { params }: { params: Promise<{ stepId: string }> }) {
  const { stepId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { decision, comment } = (await req.json()) as { decision: Decision; comment?: string };
  if (!["APPROVE", "REJECT", "RETURN"].includes(decision)) {
    return NextResponse.json({ error: "Decision must be APPROVE, REJECT or RETURN." }, { status: 400 });
  }

  const step = await prisma.approvalStep.findUnique({
    where: { id: stepId },
    include: {
      approverOrg: true,
      event: true,
      reimbursement: { include: { event: true } },
    },
  });
  if (!step) return NextResponse.json({ error: "Approval step not found" }, { status: 404 });
  if (step.status !== "PENDING") {
    return NextResponse.json({ error: "This step has already been decided." }, { status: 400 });
  }

  // Authority is membership in the approving org — nothing else (feedback #6).
  if (!canApproveForOrg(v, step.approverOrgId)) {
    return NextResponse.json(
      { error: `Only members of ${step.approverOrg.name} can act on this step.` },
      { status: 403 }
    );
  }

  const siblings = await prisma.approvalStep.findMany({
    where: step.eventId ? { eventId: step.eventId } : { reimbursementId: step.reimbursementId },
    orderBy: { stepOrder: "asc" },
  });
  const pending = currentPendingStep(siblings);
  if (!pending || pending.id !== step.id) {
    return NextResponse.json({ error: "An earlier approver in the chain hasn't acted yet." }, { status: 400 });
  }

  const newStatus = decision === "APPROVE" ? "APPROVED" : decision === "REJECT" ? "REJECTED" : "RETURNED";
  await prisma.approvalStep.update({
    where: { id: stepId },
    data: { status: newStatus, actorId: v.userId, comment: comment || null, actedAt: new Date() },
  });
  await writeAudit({
    actorId: v.userId,
    action: `APPROVAL_${newStatus}`,
    entityType: step.eventId ? "Event" : "ReimbursementRequest",
    entityId: (step.eventId ?? step.reimbursementId) as string,
    after: { org: step.approverOrg.name, decision, comment },
  });

  const refreshed = await prisma.approvalStep.findMany({
    where: step.eventId ? { eventId: step.eventId } : { reimbursementId: step.reimbursementId },
  });

  if (step.eventId && step.event) {
    if (newStatus === "REJECTED") {
      await prisma.event.update({ where: { id: step.eventId }, data: { status: "REJECTED" } });
    } else if (newStatus === "RETURNED") {
      await prisma.event.update({ where: { id: step.eventId }, data: { status: "RETURNED_FOR_REVISION" } });
    } else if (isChainFullyApproved(refreshed)) {
      await prisma.event.update({ where: { id: step.eventId }, data: { status: "APPROVED" } });
      await reserveForParticipants({
        eventId: step.event.id,
        eventTitle: step.event.sessionTitle,
        totalAmount: step.event.estimatedTotalExpense,
        participants: await getEventParticipants(step.event.id),
        actorId: v.userId,
      });
    }
  } else if (step.reimbursementId) {
    if (newStatus === "REJECTED") {
      await prisma.reimbursementRequest.update({ where: { id: step.reimbursementId }, data: { status: "REJECTED" } });
    } else if (newStatus === "RETURNED") {
      await prisma.reimbursementRequest.update({
        where: { id: step.reimbursementId },
        data: { status: "RETURNED_FOR_REVISION" },
      });
    } else if (isChainFullyApproved(refreshed)) {
      // No ledger movement yet — money hasn't left. That happens when FGC marks
      // it paid after Finance confirms offline (spec Section 5.4).
      await prisma.reimbursementRequest.update({
        where: { id: step.reimbursementId },
        data: { status: "APPROVED_AWAITING_PAYMENT" },
      });
    }
  }

  return NextResponse.json({ ok: true, newStatus });
}
