/**
 * Phase 2 end-to-end smoke test — same spirit as Phase 1's "tested via the
 * API layer with a real running server" approach. Run against a running
 * `next start`/`next dev` instance.
 *
 * Usage: BASE_URL=http://localhost:3100 npx tsx scripts/test-phase2.ts
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3100";

type Session = { cookie: string; name: string };

async function login(email: string): Promise<Session> {
  const db = await import("../src/generated/prisma");
  const { PrismaClient } = db;
  const prisma = new PrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  await prisma.$disconnect();

  const res = await fetch(`${BASE}/api/dev-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: user.id }),
  });
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error(`Login failed for ${email}: ${await res.text()}`);
  const cookie = setCookie.split(";")[0];
  return { cookie, name: user.name };
}

async function call(session: Session | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Cookie: session.cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: unknown = null;
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean, extra?: unknown) {
  if (cond) {
    passed++;
    console.log(`  OK   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}`, extra !== undefined ? JSON.stringify(extra) : "");
  }
}

async function orgIdByName(name: string, campus: string): Promise<string> {
  const db = await import("../src/generated/prisma");
  const { PrismaClient } = db;
  const prisma = new PrismaClient();
  const org = await prisma.organisation.findFirstOrThrow({ where: { name, campus: { name: campus } } });
  await prisma.$disconnect();
  return org.id;
}

async function main() {
  console.log(`\n=== Phase 2 smoke test against ${BASE} ===\n`);

  const financePres = await login("finance.hyd.president@isb.edu");
  const photoPres = await login("photo.hyd.president@isb.edu");
  const fgcHydPres = await login("fgc.hyd.president@isb.edu");
  const fgcHydLc = await login("fgc.hyd.lc@isb.edu");
  const asaHyd = await login("asa.hyd@isb.edu");
  const capdHyd = await login("capd.hyd@isb.edu");
  const consultingMoh = await login("consulting.moh.president@isb.edu");
  const superAdmin = await login("superadmin@isb.edu");

  const financeOrgId = await orgIdByName("Finance Club", "Hyderabad");
  const photoOrgId = await orgIdByName("Photography Club", "Hyderabad");
  const fgcHydOrgId = await orgIdByName("FGC", "Hyderabad");

  // ---------------------------------------------------------------
  console.log("\n-- Multi-club event: creation, co-owner accept, chain, ledger split --");
  const createRes = await call(financePres, "POST", "/api/events", {
    leadOrgId: financeOrgId,
    sessionTitle: "Joint Finance x Photography Mixer",
    agenda: "A joint networking + photo-walk event.",
    campusScope: "HYDERABAD",
    mode: "IN_PERSON",
    sessionAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    speakerClass: "INTERNAL_P2P",
    budgetFnb: 15000,
    budgetGifts: 5000,
    isMultiClub: true,
    coOwners: [{ orgId: photoOrgId, sharePercentage: 40 }],
  });
  check("multi-club event created", createRes.status === 200, createRes.data);
  const eventId = (createRes.data as { id: string }).id;

  const evAfterCreate = await call(financePres, "GET", `/api/pending-counts`);
  check("pending-counts endpoint reachable", evAfterCreate.status === 200);

  // Fetch event state via Prisma directly (no read API — pages are server components).
  const db = await import("../src/generated/prisma");
  const { PrismaClient } = db;
  const prisma = new PrismaClient();

  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { coOwners: true } });
  check("status is PENDING_COOWNER_ACCEPTANCE", ev.status === "PENDING_COOWNER_ACCEPTANCE", ev.status);
  check("estimated total is 20000", ev.estimatedTotalExpense === 20000, ev.estimatedTotalExpense);

  const coOwnerRow = ev.coOwners[0];

  // Wrong org tries to accept.
  const wrongAccept = await call(consultingMoh, "POST", `/api/events/${eventId}/coowners/${coOwnerRow.id}/act`, {
    decision: "ACCEPT",
  });
  check("unrelated org can't accept someone else's invite", wrongAccept.status === 403, wrongAccept.data);

  const accept = await call(photoPres, "POST", `/api/events/${eventId}/coowners/${coOwnerRow.id}/act`, {
    decision: "ACCEPT",
  });
  check("co-owner accept succeeds", accept.status === 200, accept.data);
  check("event enters approval chain after last accept", (accept.data as { eventStatus: string }).eventStatus === "PENDING_APPROVAL", accept.data);

  const acceptedEv = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { approvalSteps: { include: { approverOrg: true } } } });
  check("chain has FGC then ASA (₹20k band)", acceptedEv.approvalSteps.length === 2 && acceptedEv.approvalSteps[0].approverOrg.name === "FGC" && acceptedEv.approvalSteps[1].approverOrg.name === "ASA", acceptedEv.approvalSteps.map((s) => s.approverOrg.name));

  const fgcStep = acceptedEv.approvalSteps.find((s) => s.approverOrg.name === "FGC")!;
  const asaStep = acceptedEv.approvalSteps.find((s) => s.approverOrg.name === "ASA")!;

  const fgcApprove = await call(fgcHydPres, "POST", `/api/approval-steps/${fgcStep.id}/act`, { decision: "APPROVE" });
  check("FGC approves", fgcApprove.status === 200, fgcApprove.data);
  const asaApprove = await call(asaHyd, "POST", `/api/approval-steps/${asaStep.id}/act`, { decision: "APPROVE" });
  check("ASA approves — chain complete", asaApprove.status === 200, asaApprove.data);

  const approvedEv = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  check("event now APPROVED", approvedEv.status === "APPROVED", approvedEv.status);

  const financeReservation = await prisma.budgetLedgerEntry.aggregate({
    where: { eventId, orgId: financeOrgId, type: "APPROVED" },
    _sum: { amount: true },
  });
  const photoReservation = await prisma.budgetLedgerEntry.aggregate({
    where: { eventId, orgId: photoOrgId, type: "APPROVED" },
    _sum: { amount: true },
  });
  check("Finance (lead, 60%) reserved 12000", financeReservation._sum.amount === 12000, financeReservation._sum.amount);
  check("Photography (co-owner, 40%) reserved 8000", photoReservation._sum.amount === 8000, photoReservation._sum.amount);

  // ---------------------------------------------------------------
  console.log("\n-- Reimbursement participant enforcement (the fix) --");
  const badClaim = await call(fgcHydLc, "POST", "/api/reimbursements", {
    eventId,
    orgId: fgcHydOrgId, // FGC is neither lead nor a co-owner of this event
    payeeType: "INDIVIDUAL",
    paymentMethod: "UPI",
    payeeName: "Test Payee",
    upiId: "test@upi",
    expenseCategory: "MISCELLANEOUS",
    amount: 1000,
    receiptLink: "https://example.com/receipt.pdf",
    justification: "Should be rejected — FGC isn't a participant of this event.",
  });
  check("non-participant org is rejected from filing a claim", badClaim.status === 403, badClaim.data);

  const financeClaimRes = await call(financePres, "POST", "/api/reimbursements", {
    eventId,
    orgId: financeOrgId,
    payeeType: "INDIVIDUAL",
    paymentMethod: "UPI",
    payeeName: "Finance Vendor",
    upiId: "finance@upi",
    expenseCategory: "FNB_CATERING",
    amount: 10000,
    receiptLink: "https://example.com/finance-receipt.pdf",
    justification: "Catering costs for the joint mixer.",
  });
  check("lead org (Finance) can file its own claim", financeClaimRes.status === 200, financeClaimRes.data);
  const financeClaimId = (financeClaimRes.data as { id: string }).id;

  const photoClaimRes = await call(photoPres, "POST", "/api/reimbursements", {
    eventId,
    orgId: photoOrgId,
    payeeType: "VENDOR",
    paymentMethod: "BANK_TRANSFER",
    payeeName: "Photo Vendor",
    accountNumber: "12345678",
    ifscCode: "HDFC0001234",
    bankName: "HDFC Bank",
    expenseCategory: "GIFTS_MEMENTOS",
    amount: 5000,
    receiptLink: "https://example.com/photo-receipt.pdf",
    justification: "Prints and mementos.",
  });
  check("co-owner org (Photography) can file its own claim", photoClaimRes.status === 200, photoClaimRes.data);
  const photoClaimId = (photoClaimRes.data as { id: string }).id;

  // Push both claims through FGC -> ASA -> CAPD, then close.
  for (const [label, claimId, org] of [
    ["Finance", financeClaimId, financePres],
    ["Photography", photoClaimId, photoPres],
  ] as const) {
    const steps = await prisma.approvalStep.findMany({ where: { reimbursementId: claimId }, orderBy: { stepOrder: "asc" }, include: { approverOrg: true } });
    const actors = { FGC: fgcHydPres, ASA: asaHyd, CAPD: capdHyd };
    for (const step of steps) {
      const actor = actors[step.approverOrg.name as keyof typeof actors];
      const res = await call(actor, "POST", `/api/approval-steps/${step.id}/act`, { decision: "APPROVE" });
      check(`${label} claim: ${step.approverOrg.name} approves`, res.status === 200, res.data);
    }
    const closeRes = await call(fgcHydPres, "POST", `/api/reimbursements/${claimId}/close`, {});
    check(`${label} claim closed (marked paid)`, closeRes.status === 200, closeRes.data);
  }

  const financeUsed = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: financeOrgId, type: "USED" }, _sum: { amount: true } });
  const photoUsed = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: photoOrgId, type: "USED" }, _sum: { amount: true } });
  check("Finance USED = 10000", financeUsed._sum.amount === 10000, financeUsed._sum.amount);
  check("Photography USED = 5000", photoUsed._sum.amount === 5000, photoUsed._sum.amount);

  const financeApprovedAfter = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: financeOrgId, type: "APPROVED" }, _sum: { amount: true } });
  const photoApprovedAfter = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: photoOrgId, type: "APPROVED" }, _sum: { amount: true } });
  check("Finance residual reservation = 12000 - 10000 = 2000", financeApprovedAfter._sum.amount === 2000, financeApprovedAfter._sum.amount);
  check("Photography residual reservation = 8000 - 5000 = 3000", photoApprovedAfter._sum.amount === 3000, photoApprovedAfter._sum.amount);

  // ---------------------------------------------------------------
  console.log("\n-- Event close releases EACH participant's own residual --");
  const closeEventRes = await call(fgcHydPres, "POST", `/api/events/${eventId}/close`, {});
  check("event close succeeds", closeEventRes.status === 200, closeEventRes.data);

  const financeApprovedFinal = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: financeOrgId, type: "APPROVED" }, _sum: { amount: true } });
  const photoApprovedFinal = await prisma.budgetLedgerEntry.aggregate({ where: { eventId, orgId: photoOrgId, type: "APPROVED" }, _sum: { amount: true } });
  check("Finance reservation fully released (0)", Math.abs((financeApprovedFinal._sum.amount ?? 0)) < 0.01, financeApprovedFinal._sum.amount);
  check("Photography reservation fully released (0)", Math.abs((photoApprovedFinal._sum.amount ?? 0)) < 0.01, photoApprovedFinal._sum.amount);

  // ---------------------------------------------------------------
  console.log("\n-- Co-owner decline flow --");
  const create2 = await call(financePres, "POST", "/api/events", {
    leadOrgId: financeOrgId,
    sessionTitle: "Another Joint Session",
    agenda: "Testing the decline path.",
    sessionAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    budgetFnb: 5000,
    isMultiClub: true,
    coOwners: [{ orgId: photoOrgId, sharePercentage: 30 }],
  });
  check("second multi-club event created", create2.status === 200, create2.data);
  const event2Id = (create2.data as { id: string }).id;
  const ev2 = await prisma.event.findUniqueOrThrow({ where: { id: event2Id }, include: { coOwners: true } });
  const decline = await call(photoPres, "POST", `/api/events/${event2Id}/coowners/${ev2.coOwners[0].id}/act`, { decision: "DECLINE" });
  check("co-owner decline succeeds", decline.status === 200, decline.data);
  const ev2After = await prisma.event.findUniqueOrThrow({ where: { id: event2Id } });
  check("declined event returned for revision", ev2After.status === "RETURNED_FOR_REVISION", ev2After.status);

  const resubmit = await call(financePres, "PATCH", `/api/events/${event2Id}`, {
    sessionTitle: "Another Joint Session (revised, single-club)",
    agenda: "Dropped the co-owner after decline.",
    sessionAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    budgetFnb: 5000,
    isMultiClub: false,
    coOwners: [],
  });
  check("resubmission as single-club succeeds", resubmit.status === 200, resubmit.data);
  const ev2Final = await prisma.event.findUniqueOrThrow({ where: { id: event2Id } });
  check("resubmitted event auto-approved (₹5k, FGC-only band, Finance not FGC)", ev2Final.status === "PENDING_APPROVAL" || ev2Final.status === "APPROVED", ev2Final.status);

  // ---------------------------------------------------------------
  console.log("\n-- Co-owner share validation --");
  const badShareRes = await call(financePres, "POST", "/api/events", {
    leadOrgId: financeOrgId,
    sessionTitle: "Overcommitted split",
    agenda: "Shares over 100%.",
    sessionAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    budgetFnb: 5000,
    isMultiClub: true,
    coOwners: [{ orgId: photoOrgId, sharePercentage: 120 }],
  });
  check("share > 100% rejected", badShareRes.status === 400, badShareRes.data);

  const selfCoOwnerRes = await call(financePres, "POST", "/api/events", {
    leadOrgId: financeOrgId,
    sessionTitle: "Self co-owner",
    agenda: "Lead listed as its own co-owner.",
    sessionAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    budgetFnb: 5000,
    isMultiClub: true,
    coOwners: [{ orgId: financeOrgId, sharePercentage: 50 }],
  });
  check("lead org as its own co-owner rejected", selfCoOwnerRes.status === 400, selfCoOwnerRes.data);

  // ---------------------------------------------------------------
  console.log("\n-- Google Drive integration (local dev-mode fallback) --");
  const reportPatch = await call(financePres, "PATCH", `/api/events/${eventId}/report`, {
    memoObjective: "Bring both clubs together.",
    memoDiscussion: "Went well, ~80 attendees.",
    memoOutcome: "Strong positive feedback.",
  });
  check("lead org can save the post-event report", reportPatch.status === 200, reportPatch.data);

  const reportPatchByCoOwner = await call(photoPres, "PATCH", `/api/events/${eventId}/report`, {
    memoObjective: "Co-owner trying to edit — should fail.",
  });
  check("co-owner CANNOT edit the report (lead-only per spec 5.5)", reportPatchByCoOwner.status === 403, reportPatchByCoOwner.data);

  // Multipart upload via raw fetch (FormData/Blob are global in Node 22).
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("name,present\nJohn Doe,yes\n")], { type: "text/csv" }), "attendance.csv");
  form.append("category", "ATTENDANCE_SHEET");
  const uploadRes = await fetch(`${BASE}/api/events/${eventId}/attachments`, {
    method: "POST",
    headers: { Cookie: financePres.cookie },
    body: form,
  });
  const uploadData = (await uploadRes.json()) as { id: string; storage: string };
  check("attachment upload succeeds (local dev-mode fallback)", uploadRes.status === 200 && uploadData.storage === "LOCAL_DEV", uploadData);
  const attachmentId = uploadData.id;

  const authorizedDownload = await fetch(`${BASE}/api/events/${eventId}/attachments/${attachmentId}`, {
    headers: { Cookie: photoPres.cookie }, // co-owner participant
  });
  const downloadedText = await authorizedDownload.text();
  check("co-owner CAN download the attachment", authorizedDownload.status === 200 && downloadedText.includes("John Doe"), authorizedDownload.status);

  const unauthorizedDownload = await fetch(`${BASE}/api/events/${eventId}/attachments/${attachmentId}`, {
    headers: { Cookie: consultingMoh.cookie }, // unrelated org, different campus
  });
  check("unrelated org CANNOT download the attachment", unauthorizedDownload.status === 403, unauthorizedDownload.status);

  // Reimbursement receipt upload.
  const receiptForm = new FormData();
  receiptForm.append("file", new Blob([Buffer.from("fake receipt bytes")], { type: "application/pdf" }), "receipt.pdf");
  const receiptUploadRes = await fetch(`${BASE}/api/reimbursements/${financeClaimId}/attachments`, {
    method: "POST",
    headers: { Cookie: financePres.cookie },
    body: receiptForm,
  });
  check("receipt upload succeeds", receiptUploadRes.status === 200, await receiptUploadRes.text());

  // ---------------------------------------------------------------
  console.log("\n-- Exports --");
  const onDemand = await fetch(`${BASE}/api/admin/export`, { headers: { Cookie: superAdmin.cookie } });
  check("on-demand export returns an xlsx", onDemand.status === 200 && Boolean(onDemand.headers.get("content-type")?.includes("spreadsheet")), onDemand.status);

  const scheduledNoAuth = await fetch(`${BASE}/api/cron/monthly-export`);
  check("scheduled export fails closed without CRON_SECRET configured", scheduledNoAuth.status === 501, await scheduledNoAuth.json());

  await prisma.$disconnect();

  console.log(`\n=== ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Test script crashed:", e);
  process.exit(1);
});
