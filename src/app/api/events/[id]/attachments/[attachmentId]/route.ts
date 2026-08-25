import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { canAccessEventAttachments } from "@/lib/attachmentAccess";
import { readFileBytes, deleteFile } from "@/lib/driveClient";
import { writeAudit } from "@/lib/audit";

/**
 * Streams a file's bytes back to the caller after re-checking their
 * authority — this is the ONLY intended read path (spec 9.11). The file is
 * never given a bare public or "anyone with the link" URL, on Drive or off
 * it; every view goes through here.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.eventId !== id) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  if (!(await canAccessEventAttachments(v, id))) {
    return NextResponse.json({ error: "You don't have access to this session's files." }, { status: 403 });
  }

  const bytes = await readFileBytes({
    storage: attachment.storage,
    driveFileId: attachment.driveFileId,
    localPath: attachment.localPath,
  });
  if (!bytes) return NextResponse.json({ error: "File contents couldn't be retrieved." }, { status: 502 });

  return new NextResponse(bytes.buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `inline; filename="${attachment.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Lead org's submitters can remove a file they (or a teammate) uploaded in error. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!canSubmitFor(v, event.leadOrgId)) {
    return NextResponse.json({ error: "Only the lead organisation's submitters can remove files." }, { status: 403 });
  }

  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.eventId !== id) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  await deleteFile({ storage: attachment.storage, driveFileId: attachment.driveFileId, localPath: attachment.localPath });
  await prisma.attachment.delete({ where: { id: attachmentId } });
  await writeAudit({
    actorId: v.userId,
    action: "EVENT_ATTACHMENT_DELETED",
    entityType: "Event",
    entityId: id,
    before: { fileName: attachment.fileName },
  });

  return NextResponse.json({ ok: true });
}
