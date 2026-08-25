/**
 * Builds the Excel export workbook — extracted out of the on-demand export
 * route (Phase 1) so the scheduled monthly export (Phase 2, spec Section
 * 10: "a cron job (monthly) plus an on-demand endpoint") can produce
 * byte-for-byte the same report instead of a second, drifting copy of this
 * logic.
 *
 * `campusIds: null` means "every campus" (Super Admin / the scheduled job,
 * which always runs unscoped); a real array scopes it the same way the
 * on-demand export already did for a campus-bound FGC/ASA/CAPD caller.
 */
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";

export async function buildExportWorkbook(campusIds: string[] | null): Promise<Buffer> {
  const campusFilter = campusIds ? { campusId: { in: campusIds } } : {};

  const wb = new ExcelJS.Workbook();
  wb.creator = "ISB Club Budgets";
  wb.created = new Date();

  const style = (ws: ExcelJS.Worksheet) => {
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF1FF" } };
  };

  const orgs = await prisma.organisation.findMany({ where: campusFilter, include: { campus: true } });
  const orgIds = orgs.map((o) => o.id);
  const ledger = await prisma.budgetLedgerEntry.findMany({
    where: { orgId: { in: orgIds } },
    include: { org: { include: { campus: true } }, actor: true },
    orderBy: { timestamp: "asc" },
  });

  const totals = new Map<string, { a: number; ap: number; u: number }>();
  for (const o of orgs) totals.set(o.id, { a: 0, ap: 0, u: 0 });
  for (const l of ledger) {
    const t = totals.get(l.orgId)!;
    if (l.type === "ALLOTTED") t.a += l.amount;
    else if (l.type === "APPROVED") t.ap += l.amount;
    else t.u += l.amount;
  }

  const ws1 = wb.addWorksheet("Organisations");
  ws1.columns = [
    { header: "Organisation", key: "n", width: 44 },
    { header: "Type", key: "t", width: 20 },
    { header: "Campus", key: "c", width: 14 },
    { header: "Allotted", key: "a", width: 14 },
    { header: "Reserved", key: "ap", width: 14 },
    { header: "Spent", key: "u", width: 14 },
    { header: "Available", key: "av", width: 14 },
  ];
  for (const o of orgs) {
    const t = totals.get(o.id)!;
    ws1.addRow({ n: o.name, t: o.type, c: o.campus.name, a: t.a, ap: t.ap, u: t.u, av: t.a - t.ap - t.u });
  }
  style(ws1);

  const events = await prisma.event.findMany({
    where: campusFilter,
    include: { leadOrg: true, campus: true, createdBy: true, coOwners: { include: { org: true } } },
  });
  const ws2 = wb.addWorksheet("Events");
  ws2.columns = [
    { header: "Title", key: "t", width: 36 },
    { header: "Lead organisation", key: "o", width: 32 },
    { header: "Co-owners", key: "co", width: 40 },
    { header: "Campus", key: "c", width: 14 },
    { header: "Estimate", key: "e", width: 14 },
    { header: "Status", key: "s", width: 26 },
    { header: "Raised by", key: "b", width: 24 },
    { header: "Raised on", key: "d", width: 22 },
  ];
  for (const e of events)
    ws2.addRow({
      t: e.sessionTitle,
      o: e.leadOrg.name,
      co: e.coOwners.length
        ? e.coOwners.map((c) => `${c.org.name} (${c.sharePercentage}% — ${c.acceptanceStatus.toLowerCase()})`).join("; ")
        : "",
      c: e.campus.name,
      e: e.estimatedTotalExpense,
      s: e.status,
      b: e.createdBy.name,
      d: e.createdAt.toISOString().slice(0, 16).replace("T", " "),
    });
  style(ws2);

  const reimb = await prisma.reimbursementRequest.findMany({
    where: { org: campusFilter },
    include: { org: { include: { campus: true } }, event: true, createdBy: true },
  });
  const ws3 = wb.addWorksheet("Reimbursements");
  ws3.columns = [
    { header: "Event", key: "e", width: 32 },
    { header: "Filed by", key: "o", width: 32 },
    { header: "Campus", key: "c", width: 12 },
    { header: "Payee", key: "p", width: 24 },
    { header: "Payee type", key: "pt", width: 12 },
    { header: "Method", key: "m", width: 14 },
    { header: "Amount", key: "a", width: 14 },
    { header: "Category", key: "cat", width: 20 },
    { header: "Status", key: "s", width: 26 },
    { header: "Paid on", key: "d", width: 22 },
  ];
  for (const r of reimb)
    ws3.addRow({
      e: r.event.sessionTitle,
      o: r.org.name,
      c: r.org.campus.name,
      p: r.payeeName,
      pt: r.payeeType,
      m: r.paymentMethod,
      a: r.amount,
      cat: r.expenseCategory,
      s: r.status,
      d: r.closedAt ? r.closedAt.toISOString().slice(0, 16).replace("T", " ") : "",
    });
  style(ws3);
  // Bank details are deliberately omitted from the export — no reason to
  // scatter account numbers into spreadsheets that get emailed around.

  const ws4 = wb.addWorksheet("Budget ledger");
  ws4.columns = [
    { header: "Organisation", key: "o", width: 36 },
    { header: "Campus", key: "c", width: 12 },
    { header: "Type", key: "t", width: 12 },
    { header: "Amount", key: "a", width: 14 },
    { header: "Note", key: "n", width: 60 },
    { header: "By", key: "b", width: 24 },
    { header: "When", key: "w", width: 22 },
  ];
  for (const l of ledger)
    ws4.addRow({
      o: l.org.name,
      c: l.org.campus.name,
      t: l.type,
      a: l.amount,
      n: l.note ?? "",
      b: l.actor.name,
      w: l.timestamp.toISOString().slice(0, 16).replace("T", " "),
    });
  style(ws4);

  const audit = await prisma.auditLogEntry.findMany({ include: { actor: true }, orderBy: { timestamp: "asc" } });
  const ws5 = wb.addWorksheet("Audit log");
  ws5.columns = [
    { header: "Action", key: "a", width: 28 },
    { header: "Entity", key: "e", width: 22 },
    { header: "By", key: "b", width: 24 },
    { header: "When", key: "w", width: 22 },
  ];
  for (const a of audit)
    ws5.addRow({
      a: a.action,
      e: a.entityType,
      b: a.actor?.name ?? "system",
      w: a.timestamp.toISOString().slice(0, 16).replace("T", " "),
    });
  style(ws5);

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
