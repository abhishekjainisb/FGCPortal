import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { isFgcFor } from "@/lib/permissions";
import { getEventReservation, releaseResidualForAllParticipants } from "@/lib/budgetLedger";
import { getEventParticipants } from "@/lib/eventParticipants";
import { writeAudit } from "@/lib/audit";

/**
 * Close an event and release any residual reservation back to the club.
 * Without this, an event approved at ₹60,000 that only ever claims ₹45,000
 * would encumber the remaining ₹15,000 forever.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!isFgcFor(v, event.campusId)) {
    return NextResponse.json({ error: "Only FGC on this campus can close an event." }, { status: 403 });
  }
  if (event.status !== "APPROVED") {
    return NextResponse.json({ error: "Only an approved event can be closed." }, { status: 400 });
  }

  const open = await prisma.reimbursementRequest.count({
    where: { eventId: id, status: { in: ["PENDING_APPROVAL", "APPROVED_AWAITING_PAYMENT", "RETURNED_FOR_REVISION"] } },
  });
  if (open > 0) {
    return NextResponse.json(
      { error: `${open} reimbursement claim(s) are still open against this event. Settle or reject them first.` },
      { status: 400 }
    );
  }

  const totalResidualBefore = await getEventReservation(id); // whole-event figure, for the audit/response total
  const released = await releaseResidualForAllParticipants({
    eventId: id,
    participants: await getEventParticipants(id),
    actorId: v.userId,
  });
  await prisma.event.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
  await writeAudit({
    actorId: v.userId,
    action: "EVENT_CLOSED",
    entityType: "Event",
    entityId: id,
    after: { released: totalResidualBefore, perParticipant: released },
  });
  return NextResponse.json({ ok: true, released: totalResidualBefore });
}
