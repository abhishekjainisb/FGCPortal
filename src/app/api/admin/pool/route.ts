import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canEditBudgetFor } from "@/lib/permissions";
import { getCampusPool } from "@/lib/budgetLedger";
import { writeAudit } from "@/lib/audit";
import { fmtINR } from "@/lib/format";

/** FGC sets the campus master pool — the total it has to hand out that year. */
export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { campusId, masterBudget } = await req.json();
  const total = Number(masterBudget);
  if (!campusId || !Number.isFinite(total) || total < 0) {
    return NextResponse.json({ error: "Enter a valid pool amount." }, { status: 400 });
  }
  if (!canEditBudgetFor(v, campusId)) {
    return NextResponse.json({ error: "Only FGC on this campus can set its pool." }, { status: 403 });
  }

  const pool = await getCampusPool(campusId);
  if (total < pool.allottedOut) {
    return NextResponse.json(
      { error: `${fmtINR(pool.allottedOut)} is already allotted to clubs. The pool can't be set below that.` },
      { status: 400 }
    );
  }

  const before = pool.masterBudget;
  await prisma.campus.update({ where: { id: campusId }, data: { masterBudget: total } });
  await writeAudit({
    actorId: v.userId,
    action: "CAMPUS_POOL_UPDATED",
    entityType: "Campus",
    entityId: campusId,
    before: { masterBudget: before },
    after: { masterBudget: total },
  });
  return NextResponse.json({ ok: true });
}
