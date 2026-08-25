import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

/**
 * Upsert the post-event report's text fields (spec 5.3: memo
 * objective/discussion/outcome, plus manual-paste link fallbacks for anyone
 * who'd rather paste an existing link than upload — see EventReportPanel).
 * File uploads are a separate endpoint (./attachments) since they need
 * multipart handling, not JSON.
 *
 * Restricted to the LEAD org's submitters — spec 5.5 rule #7: "one club
 * must be designated lead (owns the memo)". A co-owner can see the report
 * (via the read path on the event detail page) but not edit it.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (event.status !== "APPROVED" && event.status !== "CLOSED") {
    return NextResponse.json({ error: "The post-event report is only available once a session is approved." }, { status: 400 });
  }
  if (!canSubmitFor(v, event.leadOrgId)) {
    return NextResponse.json({ error: "Only the lead organisation's submitters can edit the post-event report." }, { status: 403 });
  }

  const b = await req.json();
  const report = await prisma.eventReport.upsert({
    where: { eventId: id },
    create: {
      eventId: id,
      memoObjective: b.memoObjective ?? null,
      memoDiscussion: b.memoDiscussion ?? null,
      memoOutcome: b.memoOutcome ?? null,
      attendanceSheetLink: b.attendanceSheetLink ?? null,
      photosLink: b.photosLink ?? null,
      recordingLink: b.recordingLink ?? null,
    },
    update: {
      memoObjective: b.memoObjective ?? null,
      memoDiscussion: b.memoDiscussion ?? null,
      memoOutcome: b.memoOutcome ?? null,
      attendanceSheetLink: b.attendanceSheetLink ?? null,
      photosLink: b.photosLink ?? null,
      recordingLink: b.recordingLink ?? null,
    },
  });

  await writeAudit({
    actorId: v.userId,
    action: "EVENT_REPORT_UPDATED",
    entityType: "Event",
    entityId: id,
    after: { hasMemo: Boolean(b.memoObjective || b.memoDiscussion || b.memoOutcome) },
  });

  return NextResponse.json({ ok: true, report });
}
