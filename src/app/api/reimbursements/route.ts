import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { createApprovalSteps } from "@/lib/approvalChain";
import { getEventClaimPosition } from "@/lib/budgetLedger";
import { getEventParticipants } from "@/lib/eventParticipants";
import { writeAudit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const b = await req.json();
  const amount = Number(b.amount);
  const { eventId, orgId, payeeType, paymentMethod, payeeName, expenseCategory, receiptLink, justification } = b;

  if (!eventId || !orgId || !payeeType || !paymentMethod || !payeeName || !expenseCategory || !receiptLink || !justification) {
    return NextResponse.json({ error: "Category, amount, justification, receipt and payee details are all required." }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
  }

  // Payment detail validation depends on method.
  if (paymentMethod === "UPI" && !b.upiId) {
    return NextResponse.json({ error: "A UPI ID is required for UPI payments." }, { status: 400 });
  }
  if (paymentMethod === "BANK_TRANSFER" && (!b.accountNumber || !b.ifscCode || !b.bankName)) {
    return NextResponse.json(
      { error: "Account number, IFSC code and bank name are required for a bank transfer." },
      { status: 400 }
    );
  }

  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (event.status !== "APPROVED") {
    return NextResponse.json({ error: "Claims can only be filed against an approved event." }, { status: 400 });
  }
  if (!canSubmitFor(v, orgId)) {
    return NextResponse.json({ error: "You need to be an LC or above in this organisation to file a claim." }, { status: 403 });
  }
  // Phase 1 only ever let a claim's org be the event's lead org, but that
  // was purely a UI convention (the "new claim" page only ever offered
  // leadOrgId) — nothing at the API layer actually checked it. Now that a
  // multi-club event has more than one org with real budget on the line
  // (spec 5.5: "each participating club can independently file its own
  // reimbursement claim"), this needs to be a real, enforced rule: the
  // filing org must be the lead or an ACCEPTED co-owner, never an unrelated
  // org the caller merely happens to also hold a role in.
  const participants = await getEventParticipants(eventId);
  if (!participants.some((p) => p.orgId === orgId)) {
    return NextResponse.json(
      { error: "This organisation isn't the lead or an accepted co-owner of that session, so it can't file a claim against it." },
      { status: 403 }
    );
  }

  const r = await prisma.reimbursementRequest.create({
    data: {
      eventId,
      orgId,
      payeeType,
      paymentMethod,
      payeeName,
      upiId: paymentMethod === "UPI" ? b.upiId : null,
      accountNumber: paymentMethod === "BANK_TRANSFER" ? b.accountNumber : null,
      ifscCode: paymentMethod === "BANK_TRANSFER" ? b.ifscCode : null,
      bankName: paymentMethod === "BANK_TRANSFER" ? b.bankName : null,
      branchName: paymentMethod === "BANK_TRANSFER" ? b.branchName || null : null,
      expenseCategory,
      justification,
      amount,
      receiptLink,
      createdById: v.userId,
    },
  });

  await createApprovalSteps({
    requestType: "REIMBURSEMENT",
    amount,
    campusId: event.campusId,
    requestingOrgId: orgId,
    reimbursementId: r.id,
  });

  // Overrun is surfaced, never blocked (feedback #7) — both at the
  // whole-event level (Phase 1) and, on a multi-club event, this org's own
  // committed share (spec 9.5's validation rule: nothing stops the SUM of
  // every co-owner's claims from exceeding the total, so both numbers need
  // to be visible, not just the org-level one).
  const eventPos = await getEventClaimPosition(eventId);
  const orgPos = participants.length > 1 ? await getEventClaimPosition(eventId, orgId) : eventPos;
  await writeAudit({
    actorId: v.userId,
    action: "REIMBURSEMENT_SUBMITTED",
    entityType: "ReimbursementRequest",
    entityId: r.id,
    after: { amount, eventId, eventOverrun: eventPos.overrun, orgOverrun: orgPos.overrun },
  });

  return NextResponse.json({
    id: r.id,
    overrun: eventPos.isOverrun ? eventPos : null,
    orgOverrun: orgPos.isOverrun ? orgPos : null,
  });
}
