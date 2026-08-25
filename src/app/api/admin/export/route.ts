import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canViewAdminArea, visibleAdminCampusIds } from "@/lib/permissions";
import { buildExportWorkbook } from "@/lib/exportWorkbook";

/**
 * On-demand export, scoped to the campuses the caller actually administers
 * (feedback #3) — Hyderabad FGC's export contains no Mohali rows.
 *
 * This is a reporting convenience, NOT a backup (spec Section 9.10). Set up a
 * real database backup separately. For the recurring counterpart, see
 * /api/cron/monthly-export — both call the same buildExportWorkbook().
 */
export async function GET() {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canViewAdminArea(v)) return NextResponse.json({ error: "No export access." }, { status: 403 });

  const campusIds = visibleAdminCampusIds(v);
  const buffer = await buildExportWorkbook(v.isSuperAdmin ? null : campusIds);

  await prisma.exportSnapshot.create({
    data: { triggeredBy: "MANUAL", triggeredById: v.userId, fileLink: "ad-hoc download" },
  });

  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="isb-club-budgets-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
