import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getViewer } from "@/lib/permissions";
import { getPendingCounts } from "@/lib/pendingCounts";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const v = await getViewer(user.id);
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const counts = await getPendingCounts(v);
  return NextResponse.json(counts);
}
