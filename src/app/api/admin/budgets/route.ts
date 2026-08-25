import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canEditBudgetFor } from "@/lib/permissions";
import { recordAllotment, getCampusPool, getOrgBalances } from "@/lib/budgetLedger";
import { writeAudit } from "@/lib/audit";
import { fmtINR } from "@/lib/format";

/**
 * Allotment changes, bounded on both sides (feedback #4):
 *   ADDING    is capped at what's still unallotted in the campus master pool.
 *   REMOVING  is capped at the club's own uncommitted (available) balance —
 *             you cannot claw back money the club has already reserved against
 *             an approved event or already spent.
 */
export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { orgId, amount, note } = await req.json();
  const delta = Number(amount);
  if (!orgId || !Number.isFinite(delta) || delta === 0) {
    return NextResponse.json({ error: "Pick an organisation and enter a non-zero amount." }, { status: 400 });
  }

  const org = await prisma.organisation.findUnique({ where: { id: orgId } });
  if (!org) return NextResponse.json({ error: "Organisation not found" }, { status: 404 });
  if (!canEditBudgetFor(v, org.campusId)) {
    return NextResponse.json({ error: "Only FGC on this campus can change its allotments." }, { status: 403 });
  }

  if (delta > 0) {
    const pool = await getCampusPool(org.campusId);
    if (delta > pool.pending) {
      return NextResponse.json(
        { error: `Only ${fmtINR(pool.pending)} is left unallotted in the campus pool. You can't allot ${fmtINR(delta)}.` },
        { status: 400 }
      );
    }
  } else {
    const bal = await getOrgBalances(orgId);
    if (Math.abs(delta) > bal.available) {
      return NextResponse.json(
        {
          error: `${org.name} has only ${fmtINR(bal.available)} uncommitted. The rest is reserved against approved events or already spent, so it can't be taken back.`,
        },
        { status: 400 }
      );
    }
  }

  const entry = await recordAllotment({
    orgId,
    amount: delta,
    actorId: v.userId,
    note: note || (delta > 0 ? "Allotment increased" : "Allotment reduced"),
  });
  await writeAudit({
    actorId: v.userId,
    action: delta > 0 ? "ALLOTMENT_INCREASED" : "ALLOTMENT_REDUCED",
    entityType: "Organisation",
    entityId: orgId,
    after: { delta, note },
  });
  return NextResponse.json({ ok: true, entryId: entry.id });
}
