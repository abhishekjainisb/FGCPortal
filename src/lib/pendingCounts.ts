import { prisma } from "@/lib/prisma";
import { currentPendingStep } from "@/lib/approvalChain";
import { memberOrgIds, submittableOrgIds, type Viewer } from "@/lib/permissions";

/**
 * "Where do I need to click" counts for the nav tabs — a PM-lens addition,
 * not a spec requirement. Each tab's number is the sum of things a person
 * might not otherwise notice without opening the list:
 *   - requests currently awaiting THEIR approval (they're a member of the
 *     org that owns the next pending step),
 *   - requests THEY raised that were returned for revision and need fixing,
 *     and (Phase 2) co-owner invites awaiting THEIR org's response.
 * Super Admin sees everything.
 */
export async function getPendingCounts(v: Viewer): Promise<{ events: number; reimbursements: number }> {
  const memberIds = new Set(memberOrgIds(v));
  const submitIds = new Set(submittableOrgIds(v));

  const [pendingEvents, pendingReimb, pendingInvites] = await Promise.all([
    prisma.event.findMany({
      where: { status: { in: ["PENDING_APPROVAL", "RETURNED_FOR_REVISION"] } },
      select: {
        status: true,
        leadOrgId: true,
        approvalSteps: { select: { stepOrder: true, status: true, approverOrgId: true } },
      },
    }),
    prisma.reimbursementRequest.findMany({
      where: { status: { in: ["PENDING_APPROVAL", "RETURNED_FOR_REVISION"] } },
      select: {
        status: true,
        orgId: true,
        approvalSteps: { select: { stepOrder: true, status: true, approverOrgId: true } },
      },
    }),
    v.isSuperAdmin
      ? prisma.eventCoOwner.count({
          where: { acceptanceStatus: "PENDING", event: { status: "PENDING_COOWNER_ACCEPTANCE" } },
        })
      : prisma.eventCoOwner.count({
          where: {
            acceptanceStatus: "PENDING",
            orgId: { in: submittableOrgIds(v) },
            event: { status: "PENDING_COOWNER_ACCEPTANCE" },
          },
        }),
  ]);

  let events = pendingInvites;
  for (const e of pendingEvents) {
    if (e.status === "RETURNED_FOR_REVISION") {
      if (v.isSuperAdmin || submitIds.has(e.leadOrgId)) events++;
      continue;
    }
    const step = currentPendingStep(e.approvalSteps);
    if (step && (v.isSuperAdmin || memberIds.has(step.approverOrgId))) events++;
  }

  let reimbursements = 0;
  for (const r of pendingReimb) {
    if (r.status === "RETURNED_FOR_REVISION") {
      if (v.isSuperAdmin || submitIds.has(r.orgId)) reimbursements++;
      continue;
    }
    const step = currentPendingStep(r.approvalSteps);
    if (step && (v.isSuperAdmin || memberIds.has(step.approverOrgId))) reimbursements++;
  }

  return { events, reimbursements };
}
