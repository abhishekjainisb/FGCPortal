/**
 * PRODUCTION seed — deliberately NOT the same script as prisma/seed.ts.
 *
 * prisma/seed.ts is a dev/demo convenience: it unconditionally deletes
 * every row in every table and recreates fake users with fake @isb.edu
 * addresses (finance.hyd.president@isb.edu, etc.) and placeholder budget
 * allotments. That is exactly wrong to run against a real database with
 * real people's data in it — running it against production would both
 * destroy real data AND leave the system stocked with fictional accounts
 * that can no longer even sign in the normal way once the dev-login
 * bypass is disabled (see src/app/api/dev-login/route.ts).
 *
 * This script instead:
 *   1. Refuses to run at all if the database already has any Campus row —
 *      it is meant to run exactly ONCE, against an empty production
 *      database, right after the first deploy. It never deletes anything.
 *   2. Creates the org structure only (both campuses, all 60 student
 *      bodies + ASA/CAPD per campus, the approval-chain config) — the
 *      same structural data prisma/seed.ts creates, imported from the
 *      same prisma/orgStructure.ts so the two can't drift apart.
 *   3. Creates exactly ONE real user: a Super Admin, from
 *      SUPER_ADMIN_EMAIL / SUPER_ADMIN_NAME env vars (required — the
 *      script refuses to run without them, rather than guessing or
 *      defaulting to a placeholder). No other users, no club presidents,
 *      no LCs — onboard everyone else afterward via the Super Admin's own
 *      /admin/users bulk Excel import (already built, see UsersManager.tsx),
 *      with real ISB email addresses, not through this script.
 *   4. Sets every club's opening ALLOTTED budget to 0, not a placeholder
 *      number — so a fictional ₹1,50,000 can never accidentally look like
 *      a real allotment in production. FGC sets real allotments per club
 *      afterward through /admin/budgets, same as any other budget edit.
 *
 * Usage (once, right after the first deploy):
 *   SUPER_ADMIN_EMAIL=you@isb.edu SUPER_ADMIN_NAME="Your Name" \
 *     DATABASE_URL="<production connection string>" \
 *     npx tsx prisma/seed-production.ts
 */
import { PrismaClient, OrgType, RequestType } from "../src/generated/prisma";
import { GSB_COUNCILS, PROFESSIONAL_CLUBS, SOCIAL_CLUBS } from "./orgStructure";

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.campus.count();
  if (existing > 0) {
    throw new Error(
      `Refusing to run: this database already has ${existing} campus row(s). ` +
        `This script only ever runs once, against an empty database. If you meant to ` +
        `add/edit org structure on a live system, do it through the admin UI or a ` +
        `one-off migration instead — never re-run this script against live data.`
    );
  }

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  const superAdminName = process.env.SUPER_ADMIN_NAME;
  if (!superAdminEmail || !superAdminName) {
    throw new Error(
      "SUPER_ADMIN_EMAIL and SUPER_ADMIN_NAME must both be set. " +
        'Example: SUPER_ADMIN_EMAIL=you@isb.edu SUPER_ADMIN_NAME="Your Name" npx tsx prisma/seed-production.ts'
    );
  }

  console.log("Campuses…");
  const campuses: Record<string, string> = {};
  for (const name of ["Hyderabad", "Mohali"]) {
    const c = await prisma.campus.create({ data: { name, masterBudget: 0 } });
    campuses[name] = c.id;
  }

  console.log("Organisations (60 student bodies + ASA/CAPD per campus)…");
  const orgIndex: Record<string, string> = {};
  const createOrg = async (campusName: string, name: string, type: OrgType, approvalTierKey: string | null = null) => {
    const o = await prisma.organisation.create({ data: { name, type, campusId: campuses[campusName], approvalTierKey } });
    orgIndex[`${campusName}::${name}`] = o.id;
  };

  for (const campusName of Object.keys(campuses)) {
    for (const name of GSB_COUNCILS) {
      await createOrg(campusName, name, OrgType.GSB_COUNCIL, name === "FGC" ? "FGC" : null);
    }
    for (const name of PROFESSIONAL_CLUBS) await createOrg(campusName, name, OrgType.PROFESSIONAL_CLUB);
    for (const name of SOCIAL_CLUBS) await createOrg(campusName, name, OrgType.SOCIAL_CLUB);
    await createOrg(campusName, "ASA", OrgType.ADMIN_BODY, "ASA");
    await createOrg(campusName, "CAPD", OrgType.ADMIN_BODY, "CAPD");
  }

  console.log("Approval chain config (spec 5.2 + 5.4 thresholds)…");
  const chain = async (requestType: RequestType, min: number, max: number | null, tiers: string[]) => {
    const cfg = await prisma.approvalChainConfig.create({ data: { requestType, thresholdMin: min, thresholdMax: max } });
    await prisma.approvalChainStep.createMany({
      data: tiers.map((t, i) => ({ chainConfigId: cfg.id, stepOrder: i + 1, approverTierKey: t })),
    });
  };
  await chain(RequestType.EVENT, 0, 10000, ["FGC"]);
  await chain(RequestType.EVENT, 10001, 50000, ["FGC", "ASA"]);
  await chain(RequestType.EVENT, 50001, null, ["FGC", "ASA", "CAPD"]);
  await chain(RequestType.REIMBURSEMENT, 0, null, ["FGC", "ASA", "CAPD"]);

  console.log(`Super Admin: ${superAdminName} <${superAdminEmail}>…`);
  await prisma.user.create({ data: { email: superAdminEmail, name: superAdminName, isSuperAdmin: true } });

  const orgCount = await prisma.organisation.count();
  console.log(`\nDone. ${orgCount} organisations across 2 campuses, 0 fake users, 0 placeholder budgets.`);
  console.log("Next steps:");
  console.log(`  1. Confirm ${superAdminEmail} can request an OTP and sign in.`);
  console.log("  2. Sign in as Super Admin, go to /admin/users, and bulk-import the real roster (real ISB emails).");
  console.log("  3. Go to /admin/budgets and set each club's real opening allotment (currently 0 for all of them).");
  console.log("  4. If any club doesn't actually run on one of the two campuses, deactivate that org — the structure");
  console.log("     seeds the maximal case (every club on both campuses) per spec Section 2.6.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
