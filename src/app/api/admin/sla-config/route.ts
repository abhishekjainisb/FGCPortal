import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canEditApprovalConfig } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canEditApprovalConfig(v)) return NextResponse.json({ error: "Only Super Admin can change this." }, { status: 403 });

  const { requestType, reminderDays } = await req.json();
  if (!["EVENT", "REIMBURSEMENT"].includes(requestType)) {
    return NextResponse.json({ error: "Invalid request type." }, { status: 400 });
  }
  const days = Number(reminderDays);
  if (!Number.isFinite(days) || days < 1 || days > 90) {
    return NextResponse.json({ error: "Enter a number of days between 1 and 90." }, { status: 400 });
  }

  const before = await prisma.slaSetting.findUnique({ where: { requestType } });
  const updated = await prisma.slaSetting.upsert({
    where: { requestType },
    update: { reminderDays: days },
    create: { requestType, reminderDays: days },
  });

  await writeAudit({
    actorId: v.userId,
    action: "SLA_THRESHOLD_UPDATED",
    entityType: "SlaSetting",
    entityId: updated.id,
    before: before ? { reminderDays: before.reminderDays } : undefined,
    after: { requestType, reminderDays: days },
  });

  return NextResponse.json({ ok: true });
}
