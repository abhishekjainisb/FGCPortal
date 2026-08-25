import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere, canManageUsersFor } from "@/lib/permissions";
import { Position } from "@/generated/prisma";
import { allowedPositionsForOrg } from "@/lib/orgPositions";
import { writeAudit } from "@/lib/audit";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: userId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const { orgId, position, startDate } = await req.json();
  if (!orgId || !position) {
    return NextResponse.json({ error: "Organisation and position are required." }, { status: 400 });
  }
  if (!Object.values(Position).includes(position)) {
    return NextResponse.json({ error: "Unrecognized position." }, { status: 400 });
  }

  const org = await prisma.organisation.findUnique({ where: { id: orgId } });
  if (!org) return NextResponse.json({ error: "Organisation not found." }, { status: 404 });
  if (!canManageUsersFor(v, org.campusId)) {
    return NextResponse.json({ error: "You don't manage users on that organisation's campus." }, { status: 403 });
  }

  const allowed = allowedPositionsForOrg({ type: org.type, isApprovalBody: org.approvalTierKey !== null });
  if (!allowed.includes(position)) {
    return NextResponse.json(
      { error: `${position} isn't a valid position for ${org.name}. Valid positions: ${allowed.join(", ")}.` },
      { status: 400 }
    );
  }

  const dup = await prisma.orgMembership.findFirst({ where: { userId, orgId, position, endDate: null } });
  if (dup) {
    return NextResponse.json({ error: "That person already holds that position in that organisation." }, { status: 409 });
  }

  const membership = await prisma.orgMembership.create({
    data: {
      userId,
      orgId,
      position,
      startDate: startDate && !isNaN(Date.parse(startDate)) ? new Date(startDate) : new Date(),
    },
  });

  await writeAudit({
    actorId: v.userId,
    action: "MEMBERSHIP_ADDED",
    entityType: "OrgMembership",
    entityId: membership.id,
    after: { userId, orgId, orgName: org.name, position },
  });

  return NextResponse.json({ ok: true, membershipId: membership.id });
}
