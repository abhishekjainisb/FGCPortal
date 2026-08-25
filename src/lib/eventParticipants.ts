/**
 * Multi-club participant resolution — the ONLY place that computes "who is
 * actually splitting this event's cost, and by how much" (Phase 2, spec
 * Section 5.5).
 *
 * The lead org's share is never stored as its own row — it's the remainder
 * after co-owner shares are subtracted from 100%. A co-owner only counts
 * once it has ACCEPTED; a PENDING or DECLINED co-owner holds no budget
 * share and gets no reservation, no claim rights, nothing. This is what
 * keeps "committed % of total" and "actual ledger exposure" from drifting
 * apart if a co-owner never responds.
 */
import { prisma } from "@/lib/prisma";
import { CoOwnerAcceptanceStatus } from "@/generated/prisma";

export type Participant = {
  orgId: string;
  sharePercentage: number;
  isLead: boolean;
};

const EPS = 0.01; // percentage-point tolerance for float rounding

/** Every org actually on the hook for a share of this event's cost right now. */
export async function getEventParticipants(eventId: string): Promise<Participant[]> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: { coOwners: true },
  });
  if (!event) throw new Error("Event not found");

  const accepted = event.coOwners.filter((c) => c.acceptanceStatus === CoOwnerAcceptanceStatus.ACCEPTED);
  const coOwnerShare = accepted.reduce((s, c) => s + c.sharePercentage, 0);
  const leadShare = Math.max(0, 100 - coOwnerShare);

  const participants: Participant[] = [{ orgId: event.leadOrgId, sharePercentage: leadShare, isLead: true }];
  for (const c of accepted) {
    participants.push({ orgId: c.orgId, sharePercentage: c.sharePercentage, isLead: false });
  }
  return participants;
}

/** True once every co-owner attached to the event has responded ACCEPT (none left PENDING). */
export async function allCoOwnersAccepted(eventId: string): Promise<boolean> {
  const coOwners = await prisma.eventCoOwner.findMany({ where: { eventId } });
  return coOwners.every((c) => c.acceptanceStatus === CoOwnerAcceptanceStatus.ACCEPTED);
}

/** True if any co-owner has declined — the event needs to go back to the submitter. */
export async function anyCoOwnerDeclined(eventId: string): Promise<boolean> {
  const coOwners = await prisma.eventCoOwner.findMany({ where: { eventId } });
  return coOwners.some((c) => c.acceptanceStatus === CoOwnerAcceptanceStatus.DECLINED);
}

/**
 * Split `total` across participants' shares, rounded to paise (2dp), with
 * the LEAD absorbing the rounding remainder so the parts always sum back to
 * exactly `total` — never a few paise short or over on the ledger.
 */
export function splitAmount(total: number, participants: Participant[]): Map<string, number> {
  const out = new Map<string, number>();
  let runningSum = 0;
  const leadIndex = participants.findIndex((p) => p.isLead);

  participants.forEach((p, i) => {
    if (i === leadIndex) return; // fill lead last, see below
    const amt = Math.round(total * (p.sharePercentage / 100) * 100) / 100;
    out.set(p.orgId, amt);
    runningSum += amt;
  });
  const leadAmt = Math.round((total - runningSum) * 100) / 100;
  if (leadIndex >= 0) out.set(participants[leadIndex].orgId, leadAmt);
  return out;
}

export type CoOwnerInput = { orgId: string; sharePercentage: number };

export type CoOwnerValidationResult =
  | { ok: true; leadShare: number }
  | { ok: false; error: string };

/**
 * Validates a proposed co-owner list at submission time. Rules (none of
 * these are stated explicitly in the spec — spec 5.5 only says shares are
 * "committed" and flags the overrun problem at 9.5; these are the sane
 * defaults that make the split arithmetic well-defined):
 *   - at least one co-owner (otherwise it isn't multi-club)
 *   - no duplicate orgs, and the lead org can't also be a co-owner of itself
 *   - every share strictly between 0 and 100
 *   - shares sum to at most 100 (so the lead's implied share is >= 0)
 */
export function validateCoOwners(leadOrgId: string, raw: CoOwnerInput[]): CoOwnerValidationResult {
  if (!raw || raw.length === 0) {
    return { ok: false, error: "A multi-club event needs at least one co-owner." };
  }
  const seen = new Set<string>();
  for (const c of raw) {
    if (!c.orgId) return { ok: false, error: "Every co-owner needs an organisation selected." };
    if (c.orgId === leadOrgId) return { ok: false, error: "The lead organisation can't also be listed as its own co-owner." };
    if (seen.has(c.orgId)) return { ok: false, error: "The same organisation was added as a co-owner more than once." };
    seen.add(c.orgId);
    if (!Number.isFinite(c.sharePercentage) || c.sharePercentage <= 0 || c.sharePercentage > 100) {
      return { ok: false, error: "Each co-owner's share must be a percentage between 0 and 100." };
    }
  }
  const sum = raw.reduce((s, c) => s + c.sharePercentage, 0);
  if (sum > 100 + EPS) {
    return { ok: false, error: `Co-owner shares add up to ${sum.toFixed(1)}%, which is over 100%. Reduce one or more shares.` };
  }
  return { ok: true, leadShare: Math.max(0, 100 - sum) };
}
