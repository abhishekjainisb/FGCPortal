/**
 * Budget ledger — append-only, three buckets (spec Section 5.1).
 *
 * Semantics revised per feedback #7: "the approved amount vanishes and goes to
 * reimbursed when the money is paid back". So Approved and Used are SEPARATE
 * live buckets, and closing a reimbursement TRANSFERS value from one to the other:
 *
 *     allotted   = Σ ALLOTTED   (FGC draws this from the campus master pool)
 *     approved   = Σ APPROVED   (reserved by approved events; decremented on payout)
 *     used       = Σ USED       (actually paid out)
 *     available  = allotted − approved − used
 *
 *   Event approved for ₹60,000        → APPROVED +60,000
 *   Reimbursement of ₹45,000 closes   → APPROVED −45,000, USED +45,000
 *                                        (₹15,000 stays reserved for that event)
 *   FGC closes the event              → APPROVED −15,000 (residual released)
 *
 * The release-on-close step exists because feedback #7 didn't cover the case
 * where claims come in under the estimate. Without it, the unspent reservation
 * would encumber the club's budget forever.
 *
 * OVERRUN IS NOT BLOCKED (feedback #7). Claims may exceed the event's approved
 * amount; the system computes the overrun and surfaces it loudly at every
 * approval stage instead of refusing the request. On payout the transfer out of
 * APPROVED is floored at the remaining reservation, so APPROVED can never go
 * negative and `available` stays arithmetically honest.
 */
import { prisma } from "@/lib/prisma";
import { LedgerEntryType } from "@/generated/prisma";
import { splitAmount, type Participant } from "@/lib/eventParticipants";

export type Balances = {
  allotted: number;
  approved: number;
  used: number;
  available: number;
};

export async function getOrgBalances(orgId: string): Promise<Balances> {
  const rows = await prisma.budgetLedgerEntry.groupBy({
    by: ["type"],
    where: { orgId },
    _sum: { amount: true },
  });
  const pick = (t: LedgerEntryType) => rows.find((r) => r.type === t)?._sum.amount ?? 0;
  const allotted = pick(LedgerEntryType.ALLOTTED);
  const approved = pick(LedgerEntryType.APPROVED);
  const used = pick(LedgerEntryType.USED);
  return { allotted, approved, used, available: allotted - approved - used };
}

export async function getBalancesForOrgs(orgIds: string[]): Promise<Record<string, Balances>> {
  if (orgIds.length === 0) return {};
  const rows = await prisma.budgetLedgerEntry.groupBy({
    by: ["orgId", "type"],
    where: { orgId: { in: orgIds } },
    _sum: { amount: true },
  });
  const out: Record<string, Balances> = {};
  for (const id of orgIds) out[id] = { allotted: 0, approved: 0, used: 0, available: 0 };
  for (const r of rows) {
    const b = out[r.orgId];
    const amt = r._sum.amount ?? 0;
    if (r.type === "ALLOTTED") b.allotted += amt;
    else if (r.type === "APPROVED") b.approved += amt;
    else if (r.type === "USED") b.used += amt;
  }
  for (const id of orgIds) out[id].available = out[id].allotted - out[id].approved - out[id].used;
  return out;
}

/**
 * Campus master pool state (feedback #4). FGC can only hand out what's left in
 * the pool, and can only claw back what a club hasn't committed.
 */
export async function getCampusPool(campusId: string) {
  const campus = await prisma.campus.findUnique({ where: { id: campusId } });
  if (!campus) throw new Error("Campus not found");
  const agg = await prisma.budgetLedgerEntry.aggregate({
    where: { type: "ALLOTTED", org: { campusId } },
    _sum: { amount: true },
  });
  const allottedOut = agg._sum.amount ?? 0;
  return {
    masterBudget: campus.masterBudget,
    allottedOut,
    pending: campus.masterBudget - allottedOut,
  };
}

/**
 * Net amount still reserved against a specific event. Pass `orgId` to scope
 * to one participant's own reservation (needed once an event has more than
 * one org on the hook, Phase 2 — a co-owner's payout must only ever release
 * *that org's own* reservation, never the lead's or another co-owner's).
 * Omitting `orgId` sums across every participant, which is what the
 * whole-event overrun/residual displays inherited from Phase 1 still want.
 */
export async function getEventReservation(eventId: string, orgId?: string): Promise<number> {
  const agg = await prisma.budgetLedgerEntry.aggregate({
    where: { eventId, type: "APPROVED", ...(orgId ? { orgId } : {}) },
    _sum: { amount: true },
  });
  return agg._sum.amount ?? 0;
}

/**
 * Cumulative claim position — drives the overrun warning. Counts every claim
 * that isn't dead (rejected), because a pending claim still represents
 * intended spend the approver should see.
 *
 * Pass `orgId` to scope this to one participant's own slice of a multi-club
 * event (spec 9.5's validation rule): `approvedBudget` becomes that org's
 * committed share of the total, and `claimed` counts only claims THAT org
 * filed. Omit `orgId` for the whole-event view Phase 1 already showed
 * (every claim from every participant vs. the full estimated total) — both
 * views matter and neither replaces the other on a multi-club event.
 */
export async function getEventClaimPosition(eventId: string, orgId?: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, include: { coOwners: true } });
  if (!event) throw new Error("Event not found");

  const agg = await prisma.reimbursementRequest.aggregate({
    where: {
      eventId,
      ...(orgId ? { orgId } : {}),
      status: { in: ["PENDING_APPROVAL", "APPROVED_AWAITING_PAYMENT", "RETURNED_FOR_REVISION", "CLOSED"] },
    },
    _sum: { amount: true },
  });
  const claimed = agg._sum.amount ?? 0;

  let approvedBudget = event.estimatedTotalExpense;
  if (orgId && orgId !== event.leadOrgId) {
    const co = event.coOwners.find((c) => c.orgId === orgId);
    approvedBudget = co ? event.estimatedTotalExpense * (co.sharePercentage / 100) : 0;
  } else if (orgId === event.leadOrgId) {
    const coOwnerShare = event.coOwners
      .filter((c) => c.acceptanceStatus === "ACCEPTED")
      .reduce((s, c) => s + c.sharePercentage, 0);
    approvedBudget = event.estimatedTotalExpense * (Math.max(0, 100 - coOwnerShare) / 100);
  }

  return {
    approvedBudget,
    claimed,
    overrun: Math.max(0, claimed - approvedBudget),
    isOverrun: claimed > approvedBudget,
  };
}

export async function recordAllotment(params: {
  orgId: string;
  amount: number; // signed delta
  actorId: string;
  note?: string;
}) {
  return prisma.budgetLedgerEntry.create({
    data: { ...params, type: LedgerEntryType.ALLOTTED },
  });
}

export async function recordReservation(params: {
  orgId: string;
  eventId: string;
  amount: number; // signed: + reserve, − release
  actorId: string;
  note?: string;
}) {
  return prisma.budgetLedgerEntry.create({
    data: { ...params, type: LedgerEntryType.APPROVED },
  });
}

/**
 * Reserve budget on event approval, split across every participant's own
 * share (spec 5.5: "evaluated against the total combined expense", each
 * co-owner's cost coming out of that org's own budget). A single-club event
 * is just the degenerate case — one participant at 100% — so this replaces
 * the Phase 1 single-`recordReservation` call at every call site rather than
 * living alongside it, keeping one code path for both.
 */
export async function reserveForParticipants(params: {
  eventId: string;
  eventTitle: string;
  totalAmount: number;
  participants: Participant[];
  actorId: string;
}) {
  const { eventId, eventTitle, totalAmount, participants, actorId } = params;
  const amounts = splitAmount(totalAmount, participants);
  const isMulti = participants.length > 1;

  return prisma.$transaction(
    participants.map((p) =>
      prisma.budgetLedgerEntry.create({
        data: {
          orgId: p.orgId,
          eventId,
          amount: amounts.get(p.orgId) ?? 0,
          type: LedgerEntryType.APPROVED,
          actorId,
          note: !isMulti
            ? `Reserved on approval of "${eventTitle}"`
            : p.isLead
              ? `Reserved on approval of "${eventTitle}" (lead share, ${p.sharePercentage.toFixed(1)}%)`
              : `Reserved as co-owner (${p.sharePercentage.toFixed(1)}%) of "${eventTitle}"`,
        },
      })
    )
  );
}

/**
 * Release every participant's own residual reservation when FGC closes the
 * event (spec 9.4's auto-release, extended to the multi-club case: each
 * org's leftover gets released back to THAT org, not just the lead's).
 */
export async function releaseResidualForAllParticipants(params: {
  eventId: string;
  participants: Participant[];
  actorId: string;
}) {
  const { eventId, participants, actorId } = params;
  const released: { orgId: string; amount: number }[] = [];
  for (const p of participants) {
    const residual = await getEventReservation(eventId, p.orgId);
    if (residual > 0.5) {
      await recordReservation({
        orgId: p.orgId,
        eventId,
        amount: -residual,
        actorId,
        note: "Residual reservation released back to the club when FGC closed the event",
      });
      released.push({ orgId: p.orgId, amount: residual });
    }
  }
  return released;
}

/**
 * Payout. Transfers value APPROVED → USED, flooring the release at whatever is
 * actually still reserved so APPROVED never goes negative on an overrun.
 */
export async function recordPayout(params: {
  orgId: string;
  eventId: string;
  reimbursementId: string;
  amount: number;
  actorId: string;
}) {
  const { orgId, eventId, reimbursementId, amount, actorId } = params;
  // Scoped to THIS org's own reservation. Phase 1 called getEventReservation
  // with no org filter, which only ever gave the right answer because every
  // reimbursement's org was the event's lead org (the only org Phase 1's UI
  // let you file against). Now that a co-owner can file its own claim
  // (Phase 2, spec 5.5), releasing from the event-wide total here would
  // walk another org's reservation into the negative — this scopes it back
  // to reality.
  const reservation = await getEventReservation(eventId, orgId);
  const release = Math.min(amount, Math.max(0, reservation));

  return prisma.$transaction(async (tx) => {
    if (release > 0) {
      await tx.budgetLedgerEntry.create({
        data: {
          orgId,
          eventId,
          reimbursementId,
          type: LedgerEntryType.APPROVED,
          amount: -release,
          actorId,
          note: "Reservation converted to spend on payout",
        },
      });
    }
    return tx.budgetLedgerEntry.create({
      data: {
        orgId,
        eventId,
        reimbursementId,
        type: LedgerEntryType.USED,
        amount,
        actorId,
        note:
          release < amount
            ? `Paid out. ₹${(amount - release).toFixed(0)} of this exceeded the event's remaining reservation.`
            : "Paid out after Finance confirmed transfer offline",
      },
    });
  });
}
