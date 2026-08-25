/**
 * Approval-chain engine. The ONLY place threshold logic lives.
 *
 * Two rules that came out of review feedback #6:
 *  1. A chain step names a TIER ("FGC"/"ASA"/"CAPD"), which resolves to a real
 *     organisation on the REQUEST'S OWN CAMPUS. Hyderabad requests are approved
 *     by Hyderabad FGC/ASA/CAPD. Never Mohali's.
 *  2. SELF-APPROVAL IS DESIGNED OUT: if a resolved approver org is the same org
 *     that raised the request, that step is skipped. So an FGC event goes
 *     straight to ASA. This is what resolves the circular-authority problem the
 *     original spec flagged at Section 9.1 — FGC never approves itself.
 */
import { prisma } from "@/lib/prisma";
import { RequestType } from "@/generated/prisma";

export type ResolvedStep = { stepOrder: number; approverOrgId: string; tierKey: string };

/** Find the config band covering `amount`, then resolve + filter its tiers. */
export async function resolveChain(params: {
  requestType: RequestType;
  amount: number;
  campusId: string;
  requestingOrgId: string;
}): Promise<ResolvedStep[]> {
  const { requestType, amount, campusId, requestingOrgId } = params;

  const configs = await prisma.approvalChainConfig.findMany({
    where: { requestType, active: true },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });

  const match = configs.find((c) => {
    const min = c.thresholdMin ?? 0;
    return amount >= min && (c.thresholdMax === null || amount <= c.thresholdMax);
  });
  if (!match) {
    throw new Error(
      `No active approval chain covers ₹${amount} for ${requestType}. An admin can fix this at /admin/approval-config — it should never need a code change.`
    );
  }

  // Resolve every tier to a concrete org on this campus.
  const tierKeys = match.steps.map((s) => s.approverTierKey);
  const orgs = await prisma.organisation.findMany({
    where: { campusId, approvalTierKey: { in: tierKeys } },
  });
  const byTier = new Map(orgs.map((o) => [o.approvalTierKey as string, o.id]));

  const resolved: ResolvedStep[] = [];
  for (const s of match.steps) {
    const orgId = byTier.get(s.approverTierKey);
    if (!orgId) {
      throw new Error(
        `Campus is missing a "${s.approverTierKey}" organisation, so this request cannot be routed. Seed or create it first.`
      );
    }
    // The skip rule — an org never approves its own request.
    if (orgId === requestingOrgId) continue;
    resolved.push({ stepOrder: 0, approverOrgId: orgId, tierKey: s.approverTierKey });
  }

  // Renumber after skips so stepOrder stays 1..n contiguous.
  return resolved.map((r, i) => ({ ...r, stepOrder: i + 1 }));
}

export async function createApprovalSteps(params: {
  requestType: RequestType;
  amount: number;
  campusId: string;
  requestingOrgId: string;
  eventId?: string;
  reimbursementId?: string;
}) {
  const steps = await resolveChain(params);
  if (steps.length === 0) {
    // Every tier was skipped (only possible if the requesting org is the sole
    // approver in the band). Nothing to approve — caller must auto-approve.
    return [];
  }
  await prisma.approvalStep.createMany({
    data: steps.map((s) => ({
      eventId: params.eventId ?? null,
      reimbursementId: params.reimbursementId ?? null,
      stepOrder: s.stepOrder,
      approverOrgId: s.approverOrgId,
    })),
  });
  return steps;
}

export function currentPendingStep<T extends { stepOrder: number; status: string }>(steps: T[]): T | null {
  return [...steps].sort((a, b) => a.stepOrder - b.stepOrder).find((s) => s.status === "PENDING") ?? null;
}

export function isChainFullyApproved<T extends { status: string }>(steps: T[]): boolean {
  return steps.length > 0 && steps.every((s) => s.status === "APPROVED");
}
