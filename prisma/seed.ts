/**
 * Seed — org structure per Section 2 of the spec, rebuilt for schema v2.
 *
 * Per-campus, fully separate (feedback #3):
 *   - its own master budget pool
 *   - its own FGC, ASA, CAPD organisations
 *   - its own members; no cross-campus authority anywhere
 *
 * Approval authority comes from MEMBERSHIP in FGC/ASA/CAPD (feedback #6).
 * There is no approver role to assign.
 */
import { PrismaClient, OrgType, Position, RequestType } from "../src/generated/prisma";
import { GSB_COUNCILS, PROFESSIONAL_CLUBS, SOCIAL_CLUBS, CAMPUS_POOL } from "./orgStructure";

const prisma = new PrismaClient();

async function main() {
  console.log("Resetting…");
  await prisma.auditLogEntry.deleteMany({});
  await prisma.budgetLedgerEntry.deleteMany({});
  await prisma.approvalStep.deleteMany({});
  // Must come before reimbursementRequest/event/user deletion below:
  // uploadedById is a required FK (ON DELETE RESTRICT), so a User can't be
  // deleted while any Attachment still references them as the uploader.
  await prisma.attachment.deleteMany({});
  await prisma.reimbursementRequest.deleteMany({});
  await prisma.eventReport.deleteMany({});
  await prisma.eventCoOwner.deleteMany({});
  await prisma.event.deleteMany({});
  await prisma.approvalChainStep.deleteMany({});
  await prisma.approvalChainConfig.deleteMany({});
  await prisma.orgMembership.deleteMany({});
  await prisma.organisation.deleteMany({});
  await prisma.exportSnapshot.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.campus.deleteMany({});

  console.log("Campuses (separate master pools)…");
  const campuses: Record<string, string> = {};
  for (const name of ["Hyderabad", "Mohali"]) {
    const c = await prisma.campus.create({
      data: { name, masterBudget: CAMPUS_POOL[name] },
    });
    campuses[name] = c.id;
  }

  console.log("Organisations…");
  const orgIndex: Record<string, string> = {}; // "Campus::Name" -> id

  const createOrg = async (
    campusName: string,
    name: string,
    type: OrgType,
    approvalTierKey: string | null = null
  ) => {
    const o = await prisma.organisation.create({
      data: { name, type, campusId: campuses[campusName], approvalTierKey },
    });
    orgIndex[`${campusName}::${name}`] = o.id;
  };

  for (const campusName of Object.keys(campuses)) {
    // GSB councils. FGC is a normal council that ALSO carries the FGC approval
    // tier — same org, not a separate approver body (feedback #6).
    for (const name of GSB_COUNCILS) {
      await createOrg(campusName, name, OrgType.GSB_COUNCIL, name === "FGC" ? "FGC" : null);
    }
    for (const name of PROFESSIONAL_CLUBS) await createOrg(campusName, name, OrgType.PROFESSIONAL_CLUB);
    for (const name of SOCIAL_CLUBS) await createOrg(campusName, name, OrgType.SOCIAL_CLUB);

    // Admin bodies — real orgs with members, one per campus.
    await createOrg(campusName, "ASA", OrgType.ADMIN_BODY, "ASA");
    await createOrg(campusName, "CAPD", OrgType.ADMIN_BODY, "CAPD");
  }

  console.log("Approval chain config…");
  const chain = async (requestType: RequestType, min: number, max: number | null, tiers: string[]) => {
    const cfg = await prisma.approvalChainConfig.create({
      data: { requestType, thresholdMin: min, thresholdMax: max },
    });
    await prisma.approvalChainStep.createMany({
      data: tiers.map((t, i) => ({ chainConfigId: cfg.id, stepOrder: i + 1, approverTierKey: t })),
    });
  };
  await chain(RequestType.EVENT, 0, 10000, ["FGC"]);
  await chain(RequestType.EVENT, 10001, 50000, ["FGC", "ASA"]);
  await chain(RequestType.EVENT, 50001, null, ["FGC", "ASA", "CAPD"]);
  // Reimbursements: always the full chain regardless of amount.
  await chain(RequestType.REIMBURSEMENT, 0, null, ["FGC", "ASA", "CAPD"]);

  console.log("Users + memberships…");
  const mkUser = async (email: string, name: string, isSuperAdmin = false) =>
    (await prisma.user.create({ data: { email, name, isSuperAdmin } })).id;

  const join = async (userId: string, campusName: string, orgName: string, position: Position) => {
    await prisma.orgMembership.create({
      data: { userId, orgId: orgIndex[`${campusName}::${orgName}`], position },
    });
  };

  const superAdmin = await mkUser("superadmin@isb.edu", "Super Admin", true);

  // ---- Hyderabad ----
  const hydFgcPres = await mkUser("fgc.hyd.president@isb.edu", "Karan Malhotra");
  await join(hydFgcPres, "Hyderabad", "FGC", Position.PRESIDENT);
  const hydFgcLc = await mkUser("fgc.hyd.lc@isb.edu", "Riya Kapoor");
  await join(hydFgcLc, "Hyderabad", "FGC", Position.LC);

  const hydAsa = await mkUser("asa.hyd@isb.edu", "Anand Mehta");
  await join(hydAsa, "Hyderabad", "ASA", Position.MEMBER);
  const hydCapd = await mkUser("capd.hyd@isb.edu", "Sunita Rao");
  await join(hydCapd, "Hyderabad", "CAPD", Position.MEMBER);

  const hydFinPres = await mkUser("finance.hyd.president@isb.edu", "Aisha Verma");
  await join(hydFinPres, "Hyderabad", "Finance Club", Position.PRESIDENT);
  const hydFinLc = await mkUser("finance.hyd.lc@isb.edu", "Devansh Iyer");
  await join(hydFinLc, "Hyderabad", "Finance Club", Position.LC);
  const hydFinVol = await mkUser("finance.hyd.volunteer@isb.edu", "Nikhil Shah");
  await join(hydFinVol, "Hyderabad", "Finance Club", Position.VOLUNTEER);

  const hydPhotoPres = await mkUser("photo.hyd.president@isb.edu", "Meera Nair");
  await join(hydPhotoPres, "Hyderabad", "Photography Club", Position.PRESIDENT);

  // ---- Mohali (entirely separate people — feedback #3) ----
  const mohFgcPres = await mkUser("fgc.moh.president@isb.edu", "Simran Bedi");
  await join(mohFgcPres, "Mohali", "FGC", Position.PRESIDENT);
  const mohAsa = await mkUser("asa.moh@isb.edu", "Rajiv Chopra");
  await join(mohAsa, "Mohali", "ASA", Position.MEMBER);
  const mohCapd = await mkUser("capd.moh@isb.edu", "Preeti Sandhu");
  await join(mohCapd, "Mohali", "CAPD", Position.MEMBER);
  const mohConsPres = await mkUser("consulting.moh.president@isb.edu", "Arjun Gill");
  await join(mohConsPres, "Mohali", "Consulting Club", Position.PRESIDENT);

  console.log("Opening allotments…");
  const allot = async (campusName: string, orgName: string, amount: number, actorId: string) => {
    const orgId = orgIndex[`${campusName}::${orgName}`];
    await prisma.budgetLedgerEntry.create({
      data: { orgId, type: "ALLOTTED", amount, actorId, note: "Opening allotment" },
    });
  };
  await allot("Hyderabad", "Finance Club", 150000, hydFgcPres);
  await allot("Hyderabad", "Photography Club", 60000, hydFgcPres);
  await allot("Hyderabad", "FGC", 80000, hydFgcPres);
  await allot("Mohali", "Consulting Club", 90000, mohFgcPres);

  const orgCount = await prisma.organisation.count();
  console.log(`Done. ${orgCount} organisations across 2 campuses.`);
  console.log(`Hyderabad pool ₹${CAMPUS_POOL.Hyderabad}, Mohali pool ₹${CAMPUS_POOL.Mohali}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
