import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere, manageableCampusIds } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import type { Viewer } from "@/lib/permissions";

/** A campus-scoped FGC may only act on users who touch their own campus (or aren't placed anywhere yet). */
async function canActOnUser(v: Viewer, userId: string): Promise<boolean> {
  if (v.isSuperAdmin) return true;
  const campusIds = manageableCampusIds(v);
  const memberships = await prisma.orgMembership.findMany({ where: { userId }, include: { org: true } });
  if (memberships.length === 0) return true; // unplaced — any FGC can place/manage
  return memberships.some((m) => campusIds.includes(m.org.campusId));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (!(await canActOnUser(v, id))) {
    return NextResponse.json({ error: "That user is outside a campus you manage." }, { status: 403 });
  }
  if (target.isSuperAdmin && !v.isSuperAdmin) {
    return NextResponse.json({ error: "Only Super Admin can modify a Super Admin account." }, { status: 403 });
  }

  const body = await req.json();
  const data: { active?: boolean; name?: string } = {};
  if (typeof body.active === "boolean") {
    // Deactivating yourself would lock you out with no recovery path in this UI.
    if (target.id === v.userId && body.active === false) {
      return NextResponse.json({ error: "You can't deactivate your own account." }, { status: 400 });
    }
    data.active = body.active;
  }
  if (typeof body.name === "string" && body.name.trim()) {
    data.name = body.name.trim();
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const updated = await prisma.user.update({ where: { id }, data });
  await writeAudit({
    actorId: v.userId,
    action: typeof data.active === "boolean" ? (data.active ? "USER_ACTIVATED" : "USER_DEACTIVATED") : "USER_RENAMED",
    entityType: "User",
    entityId: id,
    before: { active: target.active, name: target.name },
    after: { active: updated.active, name: updated.name },
  });

  return NextResponse.json({ ok: true });
}
