/**
 * Access control for uploaded files (spec 9.11 — sensitive club data like
 * Spectrum Club attendance sheets shouldn't be broadly queryable). Kept
 * separate from permissions.ts because it needs to look up the event/
 * reimbursement itself and resolve co-owner participants, both of which
 * require a DB round trip — permissions.ts otherwise only ever operates on
 * an already-loaded Viewer plus plain IDs.
 */
import { prisma } from "@/lib/prisma";
import { adminMemberships, type Viewer } from "@/lib/permissions";
import { getEventParticipants } from "@/lib/eventParticipants";

/** Lead + accepted co-owners, that campus's FGC/ASA/CAPD, or Super Admin. */
export async function canAccessEventAttachments(v: Viewer, eventId: string): Promise<boolean> {
  if (v.isSuperAdmin) return true;
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) return false;
  if (adminMemberships(v).some((m) => m.campusId === event.campusId)) return true;
  const participants = await getEventParticipants(eventId);
  const participantOrgIds = new Set(participants.map((p) => p.orgId));
  return v.memberships.some((m) => participantOrgIds.has(m.orgId));
}

/** The filing org's own members, that campus's FGC/ASA/CAPD, or Super Admin. */
export async function canAccessReimbursementAttachments(v: Viewer, reimbursementId: string): Promise<boolean> {
  if (v.isSuperAdmin) return true;
  const r = await prisma.reimbursementRequest.findUnique({ where: { id: reimbursementId }, include: { event: true } });
  if (!r) return false;
  if (adminMemberships(v).some((m) => m.campusId === r.event.campusId)) return true;
  return v.memberships.some((m) => m.orgId === r.orgId);
}
