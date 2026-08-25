import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canEditApprovalConfig } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canEditApprovalConfig(v)) {
    return NextResponse.json({ error: "Only a Super Admin can change approval thresholds." }, { status: 403 });
  }

  const cfg = await prisma.approvalChainConfig.findUnique({ where: { id } });
  if (!cfg) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const b = await req.json();
  const before = { min: cfg.thresholdMin, max: cfg.thresholdMax, active: cfg.active };
  const thresholdMin = b.thresholdMin !== undefined ? Number(b.thresholdMin) : cfg.thresholdMin;
  const thresholdMax =
    b.thresholdMax === null || b.thresholdMax === "" ? null : b.thresholdMax !== undefined ? Number(b.thresholdMax) : cfg.thresholdMax;
  const active = b.active !== undefined ? Boolean(b.active) : cfg.active;

  if (thresholdMax !== null && thresholdMax < thresholdMin) {
    return NextResponse.json({ error: "Upper limit can't be below the lower limit." }, { status: 400 });
  }

  await prisma.approvalChainConfig.update({ where: { id }, data: { thresholdMin, thresholdMax, active } });
  await writeAudit({
    actorId: v.userId,
    action: "APPROVAL_CONFIG_UPDATED",
    entityType: "ApprovalChainConfig",
    entityId: id,
    before,
    after: { min: thresholdMin, max: thresholdMax, active },
  });
  return NextResponse.json({ ok: true });
}
