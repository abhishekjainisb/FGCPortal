import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { createApprovalSteps } from "@/lib/approvalChain";
import { reserveForParticipants } from "@/lib/budgetLedger";
import { checkLeadTime } from "@/lib/leadTime";
import { writeAudit } from "@/lib/audit";
import { validateCoOwners, getEventParticipants, type CoOwnerInput } from "@/lib/eventParticipants";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (event.status !== "RETURNED_FOR_REVISION") {
    return NextResponse.json({ error: "Only an event that's been returned for revision can be edited." }, { status: 400 });
  }
  if (!canSubmitFor(v, event.leadOrgId)) {
    return NextResponse.json({ error: "You can't edit this event." }, { status: 403 });
  }

  const b = await req.json();
  const num = (v: unknown, fallback: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= 0 ? x : fallback;
  };
  const lines = {
    budgetAirfare: num(b.budgetAirfare, event.budgetAirfare),
    budgetAccommodation: num(b.budgetAccommodation, event.budgetAccommodation),
    budgetGifts: num(b.budgetGifts, event.budgetGifts),
    budgetFnb: num(b.budgetFnb, event.budgetFnb),
    budgetAv: num(b.budgetAv, event.budgetAv),
    budgetAdditional: num(b.budgetAdditional, event.budgetAdditional),
  };
  const amount = Object.values(lines).reduce((s, x) => s + x, 0);
  if (amount <= 0) {
    return NextResponse.json({ error: "Enter at least one budget estimate." }, { status: 400 });
  }
  const sessionAt = b.sessionAt ? new Date(b.sessionAt) : event.sessionAt;
  const speakerClass = b.speakerClass ?? event.speakerClass;
  const mode = b.mode ?? event.mode;

  const lead = checkLeadTime({ sessionAt, speakerClass, mode });
  if (!lead.ok) {
    return NextResponse.json({ error: lead.reason }, { status: 400 });
  }

  // Multi-club (spec 5.5), extended to resubmission: a returned event can
  // have its co-owner list edited entirely — add/remove/re-split — or be
  // switched between single- and multi-club on resubmission. `b.isMultiClub`
  // absent is treated as "leave it as whatever it already was" so a plain
  // single-club edit (the common case) doesn't need to pass the flag.
  const isMultiClub = b.isMultiClub !== undefined ? Boolean(b.isMultiClub) : event.isMultiClub;
  const rawCoOwners: CoOwnerInput[] = isMultiClub
    ? (b.coOwners ?? []).map((c: { orgId: string; sharePercentage: number | string }) => ({
        orgId: c.orgId,
        sharePercentage: Number(c.sharePercentage),
      }))
    : [];
  if (isMultiClub) {
    const check = validateCoOwners(event.leadOrgId, rawCoOwners);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    const coOwnerOrgs = await prisma.organisation.findMany({ where: { id: { in: rawCoOwners.map((c) => c.orgId) } } });
    if (coOwnerOrgs.length !== rawCoOwners.length) {
      return NextResponse.json({ error: "One or more selected co-owner organisations couldn't be found." }, { status: 400 });
    }
  }

  const before = { title: event.sessionTitle, amount: event.estimatedTotalExpense, isMultiClub: event.isMultiClub };

  await prisma.$transaction(async (tx) => {
    await tx.approvalStep.deleteMany({ where: { eventId: id } });
    // Co-owner list is fully replaced on every resubmission rather than
    // diffed — simpler, and correct, since every prior response (accept or
    // decline) is now stale against whatever the lead just changed.
    await tx.eventCoOwner.deleteMany({ where: { eventId: id } });
    await tx.event.update({
      where: { id },
      data: {
        sessionTitle: b.sessionTitle ?? event.sessionTitle,
        agenda: b.agenda ?? event.agenda,
        sessionAt,
        speakerClass,
        mode,
        ...lines,
        budgetAdditionalNote: b.budgetAdditionalNote ?? event.budgetAdditionalNote,
        estimatedTotalExpense: amount,
        isMultiClub,
        status: isMultiClub ? "PENDING_COOWNER_ACCEPTANCE" : "PENDING_APPROVAL",
        ...(isMultiClub
          ? { coOwners: { create: rawCoOwners.map((c) => ({ orgId: c.orgId, sharePercentage: c.sharePercentage })) } }
          : {}),
      },
    });
  });

  if (isMultiClub) {
    await writeAudit({
      actorId: v.userId,
      action: "EVENT_RESUBMITTED_MULTI_CLUB",
      entityType: "Event",
      entityId: id,
      before,
      after: { amount, coOwners: rawCoOwners },
    });
    return NextResponse.json({ ok: true, awaitingCoOwners: true });
  }

  // Chain is rebuilt from scratch: a revised amount may cross a threshold band.
  const steps = await createApprovalSteps({
    requestType: "EVENT",
    amount,
    campusId: event.campusId,
    requestingOrgId: event.leadOrgId,
    eventId: id,
  });

  // Fixes a Phase 1 gap: resubmission never checked for the zero-step
  // auto-approve case (e.g. an org that IS an approval tier — FGC — editing
  // its own small event back down under a threshold where it's again the
  // sole approver, and self-approval is skipped). Without this, the event
  // would sit in PENDING_APPROVAL forever with nothing left to approve.
  if (steps.length === 0) {
    await prisma.event.update({ where: { id }, data: { status: "APPROVED" } });
    await reserveForParticipants({
      eventId: id,
      eventTitle: b.sessionTitle ?? event.sessionTitle,
      totalAmount: amount,
      participants: await getEventParticipants(id),
      actorId: v.userId,
    });
  }

  await writeAudit({
    actorId: v.userId,
    action: "EVENT_RESUBMITTED",
    entityType: "Event",
    entityId: id,
    before,
    after: { amount, autoApproved: steps.length === 0 },
  });
  return NextResponse.json({ ok: true });
}
