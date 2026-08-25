import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/requireUser";
import { canManageUsersAnywhere } from "@/lib/permissions";
import { buildImportTemplate } from "@/lib/userAdmin";

export async function GET() {
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageUsersAnywhere(v)) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const buffer = await buildImportTemplate();
  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="isb-user-import-template.xlsx"',
    },
  });
}
