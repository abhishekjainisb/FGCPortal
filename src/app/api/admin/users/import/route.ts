import { NextRequest, NextResponse } from "next/server";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere, manageableCampusIds } from "@/lib/permissions";
import { importUsersFromWorkbook } from "@/lib/userAdmin";
import { writeAudit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
  }

  const buffer = await file.arrayBuffer();
  const allowedCampusIds = v.isSuperAdmin ? null : manageableCampusIds(v);

  let results;
  try {
    results = await importUsersFromWorkbook(buffer, allowedCampusIds);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to parse file." }, { status: 400 });
  }

  const created = results.filter((r) => r.status === "created").length;
  const updated = results.filter((r) => r.status === "updated").length;
  const skipped = results.filter((r) => r.status === "skipped").length;

  await writeAudit({
    actorId: v.userId,
    action: "USERS_BULK_IMPORTED",
    entityType: "User",
    entityId: "bulk",
    after: { fileName: file.name, created, updated, skipped },
  });

  return NextResponse.json({ ok: true, summary: { created, updated, skipped }, rows: results });
}
