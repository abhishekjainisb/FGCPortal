import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { createApprovalSteps } from "@/lib/approvalChain";
import { reserveForParticipants } from "@/lib/budgetLedger";
import { checkLeadTime } from "@/lib/leadTime";
import { writeAudit } from "@/lib/audit";
import { allCoOwnersAccepted, getEventParticipants } from "@/lib/eventParticipants";

type Decision = "ACCEPT" | "DECLINE";

/**
 * A co-owner club responds to its invitation (spec 5.5 step 2: "must each
 * accept before the request advances to the FGC approval stage").
 *
 * ACCEPT: if this was the last outstanding co-owner, the event leaves
 * PENDING_COOWNER_ACCEPTANCE and enters the normal approval chain (5.2),
 * evaluated against the event's TOTAL amount as the spec requires — the
 * split only affects whose budget gets reserved, never which tier of
 * approver is needed.
 *
 * DECLINE: the whole event goes back to the submitter as
 * RETURNED_FOR_REVISION, same status Phase 1 already uses for "this needs a
 * human to fix something and resubmit" — editing lets the lead drop that
 * co-owner, change the split, or abandon multi-club entirely.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; coOwnerId: string }> }
) {
  const { id, coOwnerId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { decision, comment } = (await req.json()) as { decision: Decision; comment?: string };
  if (!["ACCEPT", "DECLINE"].includes(decision)) {
    return NextResponse.json({ error: "Decision must be ACCEPT or DECLINE." }, { status: 400 });
  }

  const coOwner = await prisma.eventCoOwner.findUnique({
    where: { id: coOwnerId },
    include: { event: true, org: true },
  });
  if (!coOwner || coOwner.eventId !== id) {
    return NextResponse.json({ error: "Co-ownership invite not found." }, { status: 404 });
  }
  if (coOwner.event.status !== "PENDING_COOWNER_ACCEPTANCE") {
    return NextResponse.json({ error: "This event is no longer waiting on co-owner sign-off." }, { status: 400 });
  }
  if (coOwner.acceptanceStatus !== "PENDING") {
    return NextResponse.json({ error: "This invite has already been responded to." }, { status: 400 });
  }
  if (!canSubmitFor(v, coOwner.orgId)) {
    return NextResponse.json(
      { error: `You need to be an LC or above in ${coOwner.org.name} to respond to this invite.` },
      { status: 403 }
    );
  }

  const newStatus = decision === "ACCEPT" ? "ACCEPTED" : "DECLINED";
  await prisma.eventCoOwner.update({
    where: { id: coOwnerId },
    data: { acceptanceStatus: newStatus, respondedAt: new Date(), respondedById: v.userId },
  });

  await writeAudit({
    actorId: v.userId,
    action: newStatus === "ACCEPTED" ? "EVENT_COOWNER_ACCEPTED" : "EVENT_COOWNER_DECLINED",
    entityType: "Event",
    entityId: id,
    after: { org: coOwner.org.name, sharePercentage: coOwner.sharePercentage, comment },
  });

  if (newStatus === "DECLINED") {
    await prisma.event.update({ where: { id }, data: { status: "RETURNED_FOR_REVISION" } });
    return NextResponse.json({ ok: true, eventStatus: "RETURNED_FOR_REVISION" });
  }

  // ACCEPTED — check whether that was the last one outstanding.
  const allIn = await allCoOwnersAccepted(id);
  if (!allIn) {
    return NextResponse.json({ ok: true, eventStatus: "PENDING_COOWNER_ACCEPTANCE" });
  }

  const event = coOwner.event;
  // Dates can drift between submission and the last co-owner's response;
  // recheck the lead-time gate rather than trusting the check done at
  // creation time.
  const lead = checkLeadTime({ sessionAt: event.sessionAt, speakerClass: event.speakerClass, mode: event.mode });
  if (!lead.ok) {
    await prisma.event.update({ where: { id }, data: { status: "RETURNED_FOR_REVISION" } });
    await writeAudit({
      actorId: null,
      action: "EVENT_AUTO_RETURNED_LEAD_TIME",
      entityType: "Event",
      entityId: id,
      after: { reason: lead.reason },
    });
    return NextResponse.json({ ok: true, eventStatus: "RETURNED_FOR_REVISION", reason: lead.reason });
  }

  const steps = await createApprovalSteps({
    requestType: "EVENT",
    amount: event.estimatedTotalExpense,
    campusId: event.campusId,
    requestingOrgId: event.leadOrgId,
    eventId: event.id,
  });

  if (steps.length === 0) {
    await prisma.event.update({ where: { id }, data: { status: "APPROVED" } });
    await reserveForParticipants({
      eventId: event.id,
      eventTitle: event.sessionTitle,
      totalAmount: event.estimatedTotalExpense,
      participants: await getEventParticipants(event.id),
      actorId: v.userId,
    });
    return NextResponse.json({ ok: true, eventStatus: "APPROVED" });
  }

  await prisma.event.update({ where: { id }, data: { status: "PENDING_APPROVAL" } });
  return NextResponse.json({ ok: true, eventStatus: "PENDING_APPROVAL" });
}
