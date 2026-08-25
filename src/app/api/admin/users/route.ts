import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere, manageableCampusIds } from "@/lib/permissions";
import { isAllowedEmailDomain } from "@/lib/mailer";
import { writeAudit } from "@/lib/audit";

export async function GET() {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const campusIds = manageableCampusIds(v);
  const users = await prisma.user.findMany({
    where: v.isSuperAdmin
      ? {}
      : {
          OR: [
            { memberships: { some: { org: { campusId: { in: campusIds } } } } },
            // Registered-but-unplaced users have no membership yet — a
            // campus-scoped FGC still needs to see and place them, so they
            // aren't filtered out just for having zero memberships.
            { memberships: { none: {} } },
          ],
        },
    include: {
      memberships: {
        include: { org: { include: { campus: true } } },
        orderBy: { startDate: "desc" },
      },
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      active: u.active,
      isSuperAdmin: u.isSuperAdmin,
      memberships: u.memberships.map((m) => ({
        id: m.id,
        orgId: m.orgId,
        orgName: m.org.name,
        campusName: m.org.campus.name,
        campusId: m.org.campusId,
        position: m.position,
        startDate: m.startDate,
        endDate: m.endDate,
        isApprovalBody: m.org.approvalTierKey !== null,
      })),
    })),
  });
}

export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const { email, name } = await req.json();
  if (!email || typeof email !== "string" || !name || typeof name !== "string") {
    return NextResponse.json({ error: "Email and name are required." }, { status: 400 });
  }
  const normalized = email.toLowerCase().trim();
  if (!normalized.includes("@")) {
    return NextResponse.json({ error: "That doesn't look like a valid email." }, { status: 400 });
  }
  if (!isAllowedEmailDomain(normalized)) {
    return NextResponse.json({ error: "That email domain isn't allowed." }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  if (existing) {
    return NextResponse.json({ error: "That email is already registered." }, { status: 409 });
  }

  const user = await prisma.user.create({ data: { email: normalized, name: name.trim() } });
  await writeAudit({
    actorId: v.userId,
    action: "USER_CREATED",
    entityType: "User",
    entityId: user.id,
    after: { email: normalized, name: name.trim() },
  });

  return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.name } });
}
