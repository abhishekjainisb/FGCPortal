/**
 * Authority model v2 — everything derives from ORG MEMBERSHIP (feedback #6).
 *
 * There is no "FGC approver" role to assign. If you are an active member of the
 * FGC organisation on the Hyderabad campus, you can approve at the FGC tier for
 * Hyderabad requests. Nothing else grants that.
 *
 * Campus separation is absolute (feedback #3): membership is in a campus-scoped
 * org, so a Hyderabad FGC member has zero authority or visibility over Mohali.
 */
import { prisma } from "@/lib/prisma";
import { Position } from "@/generated/prisma";

export type Membership = {
  orgId: string;
  orgName: string;
  campusId: string;
  campusName: string;
  approvalTierKey: string | null;
  position: Position;
};

export type Viewer = {
  userId: string;
  name: string;
  isSuperAdmin: boolean;
  memberships: Membership[];
};

/**
 * Positions senior enough to APPROVE on behalf of an approval body.
 *
 * Feedback #6 said "anyone from that org can", so this includes VOLUNTEER —
 * meaning a volunteer in FGC can clear a ₹5,00,000 event. That is a real
 * control weakness, implemented as instructed and flagged rather than quietly
 * overridden. To floor it at LC and above, delete the first two entries.
 */
const APPROVAL_POSITIONS: Position[] = [
  Position.VOLUNTEER,
  Position.MEMBER,
  Position.LC,
  Position.VP,
  Position.PRESIDENT,
  Position.DIRECTOR,
];

/** Positions allowed to submit requests on behalf of their org (spec Section 4). */
const SUBMIT_POSITIONS: Position[] = [Position.LC, Position.VP, Position.PRESIDENT, Position.DIRECTOR];

export async function getViewer(userId: string): Promise<Viewer | null> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.active) return null;

  const now = new Date();
  const rows = await prisma.orgMembership.findMany({
    where: {
      userId,
      startDate: { lte: now },
      OR: [{ endDate: null }, { endDate: { gte: now } }],
    },
    include: { org: { include: { campus: true } } },
  });

  return {
    userId: user.id,
    name: user.name,
    isSuperAdmin: user.isSuperAdmin,
    memberships: rows.map((m) => ({
      orgId: m.orgId,
      orgName: m.org.name,
      campusId: m.org.campusId,
      campusName: m.org.campus.name,
      approvalTierKey: m.org.approvalTierKey,
      position: m.position,
    })),
  };
}

/** Orgs where this person holds a position senior enough to submit. */
export function submittableOrgIds(v: Viewer): string[] {
  return v.memberships.filter((m) => SUBMIT_POSITIONS.includes(m.position)).map((m) => m.orgId);
}

/** Every org this person belongs to, at any position. */
export function memberOrgIds(v: Viewer): string[] {
  return v.memberships.map((m) => m.orgId);
}

export function canSubmitFor(v: Viewer, orgId: string): boolean {
  if (v.isSuperAdmin) return true;
  return submittableOrgIds(v).includes(orgId);
}

/** Can this person act on an approval step assigned to `approverOrgId`? */
export function canApproveForOrg(v: Viewer, approverOrgId: string): boolean {
  if (v.isSuperAdmin) return true;
  return v.memberships.some(
    (m) => m.orgId === approverOrgId && APPROVAL_POSITIONS.includes(m.position)
  );
}

/** Approval-body memberships (FGC/ASA/CAPD), which confer admin visibility. */
export function adminMemberships(v: Viewer): Membership[] {
  return v.memberships.filter((m) => m.approvalTierKey !== null);
}

export function isFgcFor(v: Viewer, campusId: string): boolean {
  if (v.isSuperAdmin) return true;
  return v.memberships.some((m) => m.approvalTierKey === "FGC" && m.campusId === campusId);
}

/** Campuses whose all-org analytics this person may see. */
export function visibleAdminCampusIds(v: Viewer): string[] {
  if (v.isSuperAdmin) return []; // empty + isSuperAdmin => all campuses
  return Array.from(new Set(adminMemberships(v).map((m) => m.campusId)));
}

export function canViewAdminArea(v: Viewer): boolean {
  return v.isSuperAdmin || adminMemberships(v).length > 0;
}

/** FGC of a campus edits that campus's allotments; nobody else does. */
export function canEditBudgetFor(v: Viewer, campusId: string): boolean {
  return isFgcFor(v, campusId);
}

/** Only FGC of the request's campus closes a reimbursement (spec Section 8.4). */
export function canCloseReimbursement(v: Viewer, campusId: string): boolean {
  return isFgcFor(v, campusId);
}

export function canEditApprovalConfig(v: Viewer): boolean {
  return v.isSuperAdmin;
}

/**
 * User provisioning authority (added post-Phase-1, on explicit request):
 * "only super admin or FGC" — scoped the same way budget-editing already is
 * (spec Section 4/8.6), so Hyderabad FGC can register/deactivate users and
 * assign memberships only within Hyderabad orgs, not Mohali's. Super Admin is
 * unscoped.
 */
export function canManageUsersFor(v: Viewer, campusId: string): boolean {
  return isFgcFor(v, campusId);
}

export function canManageUsersAnywhere(v: Viewer): boolean {
  if (v.isSuperAdmin) return true;
  return v.memberships.some((m) => m.approvalTierKey === "FGC");
}

/** Campuses this person may provision users/memberships for. Empty + isSuperAdmin => all. */
export function manageableCampusIds(v: Viewer): string[] {
  if (v.isSuperAdmin) return [];
  return Array.from(
    new Set(v.memberships.filter((m) => m.approvalTierKey === "FGC").map((m) => m.campusId))
  );
}
