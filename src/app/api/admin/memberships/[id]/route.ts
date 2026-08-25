import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere, canManageUsersFor } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const membership = await prisma.orgMembership.findUnique({ where: { id }, include: { org: true } });
  if (!membership) return NextResponse.json({ error: "Membership not found." }, { status: 404 });
  if (!canManageUsersFor(v, membership.org.campusId)) {
    return NextResponse.json({ error: "You don't manage users on that organisation's campus." }, { status: 403 });
  }

  const body = await req.json();
  // Ending a membership (turnover/offboarding) is deliberately a soft edit —
  // setting endDate, never deleting the row — so past approvals this person
  // took while a member stay attributable (spec's audit-trail requirement).
  if (body.action === "end") {
    const updated = await prisma.orgMembership.update({
      where: { id },
      data: { endDate: body.endDate && !isNaN(Date.parse(body.endDate)) ? new Date(body.endDate) : new Date() },
    });
    await writeAudit({
      actorId: v.userId,
      action: "MEMBERSHIP_ENDED",
      entityType: "OrgMembership",
      entityId: id,
      before: { endDate: membership.endDate },
      after: { endDate: updated.endDate },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
