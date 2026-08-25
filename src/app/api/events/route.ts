import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { createApprovalSteps } from "@/lib/approvalChain";
import { reserveForParticipants } from "@/lib/budgetLedger";
import { checkLeadTime } from "@/lib/leadTime";
import { writeAudit } from "@/lib/audit";
import { validateCoOwners, getEventParticipants, type CoOwnerInput } from "@/lib/eventParticipants";

const n = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) && x > 0 ? x : 0;
};

export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const b = await req.json();
  const { leadOrgId, sessionTitle, agenda } = b;
  if (!leadOrgId || !sessionTitle || !agenda) {
    return NextResponse.json({ error: "Session title, agenda and organisation are required." }, { status: 400 });
  }
  if (!canSubmitFor(v, leadOrgId)) {
    return NextResponse.json({ error: "You need to be an LC or above in this organisation to raise a session." }, { status: 403 });
  }

  const org = await prisma.organisation.findUnique({ where: { id: leadOrgId } });
  if (!org) return NextResponse.json({ error: "Organisation not found" }, { status: 404 });

  // Multi-club (spec 5.5): validate the proposed co-owner split up front,
  // before anything is written. `isMultiClub` with an empty/absent co-owner
  // list is treated as a client bug, not silently downgraded to single-club.
  const isMultiClub = Boolean(b.isMultiClub);
  const rawCoOwners: CoOwnerInput[] = isMultiClub
    ? (b.coOwners ?? []).map((c: { orgId: string; sharePercentage: number | string }) => ({
        orgId: c.orgId,
        sharePercentage: Number(c.sharePercentage),
      }))
    : [];
  if (isMultiClub) {
    const check = validateCoOwners(leadOrgId, rawCoOwners);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    // Every co-owner org must actually exist.
    const coOwnerOrgs = await prisma.organisation.findMany({ where: { id: { in: rawCoOwners.map((c) => c.orgId) } } });
    if (coOwnerOrgs.length !== rawCoOwners.length) {
      return NextResponse.json({ error: "One or more selected co-owner organisations couldn't be found." }, { status: 400 });
    }
  }

  // Total is computed server-side from the line items — never trusted from the
  // client, because the approval threshold keys off it.
  const lines = {
    budgetAirfare: n(b.budgetAirfare),
    budgetAccommodation: n(b.budgetAccommodation),
    budgetGifts: n(b.budgetGifts),
    budgetFnb: n(b.budgetFnb),
    budgetAv: n(b.budgetAv),
    budgetAdditional: n(b.budgetAdditional),
  };
  const total = Object.values(lines).reduce((s, x) => s + x, 0);
  if (total <= 0) {
    return NextResponse.json({ error: "Enter at least one budget estimate." }, { status: 400 });
  }

  const speakerClass = b.speakerClass ?? "INTERNAL_P2P";
  const mode = b.mode ?? "IN_PERSON";
  const sessionAt = b.sessionAt ? new Date(b.sessionAt) : null;

  const event = await prisma.event.create({
    data: {
      sessionTitle,
      agenda,
      campusScope: b.campusScope ?? "HYDERABAD",
      mode,
      sessionAt,
      expectedStudents: b.expectedStudents ? Number(b.expectedStudents) : null,
      registrationLink: b.registrationLink || null,
      draftInviteEmail: b.draftInviteEmail || null,
      speakerName: b.speakerName || null,
      speakerDesignation: b.speakerDesignation || null,
      speakerClass,
      speakerRequirements: b.speakerRequirements || null,
      ...lines,
      budgetAdditionalNote: b.budgetAdditionalNote || null,
      estimatedTotalExpense: total,
      leadOrgId,
      isMultiClub,
      createdById: v.userId,
      campusId: org.campusId,
      // Multi-club events wait for every co-owner to sign off before the
      // approval chain even gets built (spec 5.5 step 2). Single-club events
      // go straight into the chain, unchanged from Phase 1.
      status: isMultiClub ? "PENDING_COOWNER_ACCEPTANCE" : "PENDING_APPROVAL",
      ...(isMultiClub
        ? {
            coOwners: {
              create: rawCoOwners.map((c) => ({ orgId: c.orgId, sharePercentage: c.sharePercentage })),
            },
          }
        : {}),
    },
  });

  // Lead-time gate: "submissions below threshold will be auto-rejected and
  // returned for resubmission". Bounced before any approver is troubled,
  // and before co-owners are even asked to weigh in.
  const lead = checkLeadTime({ sessionAt, speakerClass, mode });
  if (!lead.ok) {
    await prisma.event.update({ where: { id: event.id }, data: { status: "RETURNED_FOR_REVISION" } });
    await writeAudit({
      actorId: null,
      action: "EVENT_AUTO_RETURNED_LEAD_TIME",
      entityType: "Event",
      entityId: event.id,
      after: { reason: lead.reason, requiredDays: lead.requiredDays, actualDays: lead.actualDays },
    });
    return NextResponse.json({ id: event.id, autoReturned: true, reason: lead.reason });
  }

  if (isMultiClub) {
    await writeAudit({
      actorId: v.userId,
      action: "EVENT_SUBMITTED_MULTI_CLUB",
      entityType: "Event",
      entityId: event.id,
      after: { sessionTitle, total, coOwners: rawCoOwners },
    });
    return NextResponse.json({ id: event.id, awaitingCoOwners: true });
  }

  const steps = await createApprovalSteps({
    requestType: "EVENT",
    amount: total,
    campusId: org.campusId,
    requestingOrgId: leadOrgId,
    eventId: event.id,
  });

  // Every tier resolved to the requesting org itself, so there is nobody left to
  // sign off (e.g. FGC raising a small session where FGC is the whole chain).
  if (steps.length === 0) {
    await prisma.event.update({ where: { id: event.id }, data: { status: "APPROVED" } });
    await reserveForParticipants({
      eventId: event.id,
      eventTitle: sessionTitle,
      totalAmount: total,
      participants: await getEventParticipants(event.id),
      actorId: v.userId,
    });
  }

  await writeAudit({
    actorId: v.userId,
    action: "EVENT_SUBMITTED",
    entityType: "Event",
    entityId: event.id,
    after: { sessionTitle, total, autoApproved: steps.length === 0 },
  });
  return NextResponse.json({ id: event.id });
}
