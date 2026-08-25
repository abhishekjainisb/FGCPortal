import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canCloseReimbursement } from "@/lib/permissions";
import { recordPayout } from "@/lib/budgetLedger";
import { writeAudit } from "@/lib/audit";

/** FGC marks a claim paid once Finance confirms the transfer offline (spec 5.4). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const r = await prisma.reimbursementRequest.findUnique({
    where: { id },
    include: { event: true },
  });
  if (!r) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (!canCloseReimbursement(v, r.event.campusId)) {
    return NextResponse.json({ error: "Only FGC on this campus can mark a claim paid." }, { status: 403 });
  }
  if (r.status !== "APPROVED_AWAITING_PAYMENT") {
    return NextResponse.json({ error: "Only a fully approved claim awaiting payment can be marked paid." }, { status: 400 });
  }

  await prisma.reimbursementRequest.update({
    where: { id },
    data: { status: "CLOSED", closedAt: new Date(), closedById: v.userId },
  });

  // Approved → Used transfer (feedback #7).
  await recordPayout({
    orgId: r.orgId,
    eventId: r.eventId,
    reimbursementId: r.id,
    amount: r.amount,
    actorId: v.userId,
  });

  await writeAudit({
    actorId: v.userId,
    action: "REIMBURSEMENT_PAID",
    entityType: "ReimbursementRequest",
    entityId: id,
    after: { amount: r.amount },
  });
  return NextResponse.json({ ok: true });
}
