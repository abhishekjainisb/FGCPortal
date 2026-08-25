import { prisma } from "@/lib/prisma";
import { RequestType } from "@/generated/prisma";
import { currentPendingStep } from "@/lib/approvalChain";

const DEFAULTS: Record<RequestType, number> = { EVENT: 2, REIMBURSEMENT: 3 };

/** Returns the configured reminder threshold, seeding a sane default row on first read. */
export async function getSlaSetting(requestType: RequestType): Promise<number> {
  const row = await prisma.slaSetting.findUnique({ where: { requestType } });
  if (row) return row.reminderDays;
  const created = await prisma.slaSetting.create({
    data: { requestType, reminderDays: DEFAULTS[requestType] },
  });
  return created.reminderDays;
}

export async function getAllSlaSettings(): Promise<Record<RequestType, number>> {
  const [events, reimb] = await Promise.all([getSlaSetting("EVENT"), getSlaSetting("REIMBURSEMENT")]);
  return { EVENT: events, REIMBURSEMENT: reimb };
}

/**
 * Days the request has been sitting at its CURRENT pending step — i.e. since
 * the previous step was approved (or since submission, for the first step).
 * Returns null once the chain is done (nothing currently pending).
 */
export function daysPendingAtCurrentStep<T extends { stepOrder: number; status: string; actedAt: Date | null }>(
  steps: T[],
  requestCreatedAt: Date
): number | null {
  const pending = currentPendingStep(steps);
  if (!pending) return null;
  const prevStep = [...steps]
    .filter((s) => s.stepOrder === pending.stepOrder - 1)
    .find((s) => s.status === "APPROVED");
  const since = prevStep?.actedAt ?? requestCreatedAt;
  return Math.floor((Date.now() - since.getTime()) / 86400000);
}
