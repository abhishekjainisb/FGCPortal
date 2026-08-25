import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { Position } from "@/generated/prisma";
import { isAllowedEmailDomain } from "@/lib/mailer";
import { allowedPositionsForOrg } from "@/lib/orgPositions";

export type ImportRowResult =
  | { row: number; email: string; status: "created" | "updated"; membership?: string }
  | { row: number; email: string; status: "skipped"; reason: string };

const POSITION_VALUES = Object.values(Position) as string[];

function normalizePosition(raw: string): Position | null {
  const key = raw.trim().toUpperCase().replace(/\s+/g, "_");
  return POSITION_VALUES.includes(key) ? (key as Position) : null;
}

/**
 * Parses a bulk-migration workbook and creates/updates User + OrgMembership
 * rows. Designed to run once against a spreadsheet of everyone's existing
 * leadership rosters, but safe to re-run (upserts by email; membership rows
 * are only added if an identical active one doesn't already exist).
 *
 * Expected columns (case-insensitive header match), one row per person per
 * organisation they hold a position in:
 *   email | name | campus | organisation | position | start_date (optional)
 *
 * A row with only email+name and no organisation/position registers the
 * person without placing them anywhere yet — deliberately supported, since a
 * migration file may list people who haven't been assigned to a club by the
 * time of import (spec's own gap 9.2 territory: turnover/placement is an ISB
 * decision, not something to force through a spreadsheet).
 *
 * `allowedCampusIds`: null means unrestricted (Super Admin). A non-null array
 * scopes the import to only those campuses — an FGC member importing a
 * roster that includes rows for the other campus gets those rows skipped
 * with a clear reason, not silently dropped or silently allowed.
 */
export async function importUsersFromWorkbook(
  buffer: ArrayBuffer,
  allowedCampusIds: string[] | null
): Promise<ImportRowResult[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const headerRow = ws.getRow(1);
  const colIndex: Record<string, number> = {};
  headerRow.eachCell((cell, colNumber) => {
    const key = String(cell.value ?? "").trim().toLowerCase().replace(/\s+/g, "_");
    if (key) colIndex[key] = colNumber;
  });

  const required = ["email", "name"];
  for (const r of required) {
    if (!(r in colIndex)) {
      throw new Error(`Missing required column "${r}" in the uploaded sheet.`);
    }
  }

  const campuses = await prisma.campus.findMany();
  const campusByName = new Map(campuses.map((c) => [c.name.toLowerCase(), c]));

  const results: ImportRowResult[] = [];

  for (let rowNumber = 2; rowNumber <= ws.rowCount; rowNumber++) {
    const row = ws.getRow(rowNumber);
    const get = (key: string) => {
      const idx = colIndex[key];
      if (!idx) return "";
      const v = row.getCell(idx).value;
      if (v === null || v === undefined) return "";
      if (typeof v === "object" && "text" in (v as object)) return String((v as { text: unknown }).text ?? "");
      return String(v).trim();
    };

    const email = get("email").toLowerCase();
    if (!email) continue; // blank row, skip silently rather than reporting noise

    const name = get("name");
    const campusName = get("campus");
    const orgName = get("organisation") || get("org") || get("student_body");
    const positionRaw = get("position");
    const startDateRaw = get("start_date");

    if (!name) {
      results.push({ row: rowNumber, email, status: "skipped", reason: "Missing name." });
      continue;
    }
    if (!email.includes("@")) {
      results.push({ row: rowNumber, email, status: "skipped", reason: "Invalid email." });
      continue;
    }
    if (!isAllowedEmailDomain(email)) {
      results.push({ row: rowNumber, email, status: "skipped", reason: "Email domain not allowed." });
      continue;
    }

    // Resolve campus/org only if the row actually specifies one — a
    // register-only row is legal (see docstring above).
    let campus: (typeof campuses)[number] | undefined;
    if (campusName) {
      campus = campusByName.get(campusName.toLowerCase());
      if (!campus) {
        results.push({ row: rowNumber, email, status: "skipped", reason: `Unknown campus "${campusName}".` });
        continue;
      }
      if (allowedCampusIds && !allowedCampusIds.includes(campus.id)) {
        results.push({
          row: rowNumber,
          email,
          status: "skipped",
          reason: `You can only import users for your own campus (row specifies "${campusName}").`,
        });
        continue;
      }
    }

    let org: { id: string; name: string; campusId: string; type: string; approvalTierKey: string | null } | null = null;
    if (orgName) {
      if (!campus) {
        results.push({ row: rowNumber, email, status: "skipped", reason: "Organisation given without a campus." });
        continue;
      }
      const orgsOnCampus = await prisma.organisation.findMany({ where: { campusId: campus.id } });
      org = orgsOnCampus.find((o) => o.name.toLowerCase() === orgName.toLowerCase()) ?? null;
      if (!org) {
        results.push({
          row: rowNumber,
          email,
          status: "skipped",
          reason: `Unknown organisation "${orgName}" on ${campus.name}.`,
        });
        continue;
      }
    }

    let position: Position | null = null;
    if (org) {
      if (!positionRaw) {
        results.push({ row: rowNumber, email, status: "skipped", reason: "Organisation given without a position." });
        continue;
      }
      position = normalizePosition(positionRaw);
      if (!position) {
        results.push({
          row: rowNumber,
          email,
          status: "skipped",
          reason: `Unrecognized position "${positionRaw}". Use one of: ${POSITION_VALUES.join(", ")}.`,
        });
        continue;
      }
      const allowed = allowedPositionsForOrg({ type: org.type, isApprovalBody: org.approvalTierKey !== null });
      if (!allowed.includes(position)) {
        results.push({
          row: rowNumber,
          email,
          status: "skipped",
          reason: `"${position}" isn't valid for ${org.name} (${org.type.replaceAll("_", " ").toLowerCase()}). Valid: ${allowed.join(", ")}.`,
        });
        continue;
      }
    }

    const startDate = startDateRaw && !isNaN(Date.parse(startDateRaw)) ? new Date(startDateRaw) : new Date();

    const existing = await prisma.user.findUnique({ where: { email } });
    const user = await prisma.user.upsert({
      where: { email },
      update: { name },
      create: { email, name },
    });

    if (org && position) {
      const dup = await prisma.orgMembership.findFirst({
        where: { userId: user.id, orgId: org.id, position, endDate: null },
      });
      if (!dup) {
        await prisma.orgMembership.create({
          data: { userId: user.id, orgId: org.id, position, startDate },
        });
      }
      results.push({
        row: rowNumber,
        email,
        status: existing ? "updated" : "created",
        membership: `${position} · ${org.name}`,
      });
    } else {
      results.push({ row: rowNumber, email, status: existing ? "updated" : "created" });
    }
  }

  return results;
}

/** Builds a blank template workbook with headers and a reference sheet of valid org/campus names. */
export async function buildImportTemplate(): Promise<ExcelJS.Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Users");
  ws.columns = [
    { header: "email", key: "email", width: 30 },
    { header: "name", key: "name", width: 24 },
    { header: "campus", key: "campus", width: 14 },
    { header: "organisation", key: "organisation", width: 36 },
    { header: "position", key: "position", width: 14 },
    { header: "start_date", key: "start_date", width: 14 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({
    email: "example.student@isb.edu",
    name: "Example Student",
    campus: "Hyderabad",
    organisation: "Finance Club",
    position: "LC",
    start_date: "",
  });

  const ref = wb.addWorksheet("Valid values");
  ref.columns = [
    { header: "Campuses", key: "c", width: 20 },
    { header: "Organisations", key: "o", width: 40 },
    { header: "Positions", key: "p", width: 16 },
  ];
  ref.getRow(1).font = { bold: true };

  const campuses = await prisma.campus.findMany({ orderBy: { name: "asc" } });
  const orgs = await prisma.organisation.findMany({
    include: { campus: true },
    orderBy: [{ campus: { name: "asc" } }, { name: "asc" }],
  });
  const maxLen = Math.max(campuses.length, orgs.length, POSITION_VALUES.length);
  for (let i = 0; i < maxLen; i++) {
    ref.addRow({
      c: campuses[i]?.name ?? "",
      o: orgs[i] ? `${orgs[i].name} (${orgs[i].campus.name})` : "",
      p: POSITION_VALUES[i] ?? "",
    });
  }

  return wb.xlsx.writeBuffer();
}
