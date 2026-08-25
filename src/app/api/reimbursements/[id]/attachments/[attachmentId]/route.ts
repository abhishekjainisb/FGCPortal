import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { canAccessReimbursementAttachments } from "@/lib/attachmentAccess";
import { readFileBytes, deleteFile } from "@/lib/driveClient";
import { writeAudit } from "@/lib/audit";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.reimbursementId !== id) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  if (!(await canAccessReimbursementAttachments(v, id))) {
    return NextResponse.json({ error: "You don't have access to this claim's files." }, { status: 403 });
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

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const r = await prisma.reimbursementRequest.findUnique({ where: { id } });
  if (!r) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (!canSubmitFor(v, r.orgId)) {
    return NextResponse.json({ error: "Only the filing organisation's submitters can remove receipts." }, { status: 403 });
  }

  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.reimbursementId !== id) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  await deleteFile({ storage: attachment.storage, driveFileId: attachment.driveFileId, localPath: attachment.localPath });
  await prisma.attachment.delete({ where: { id: attachmentId } });
  await writeAudit({
    actorId: v.userId,
    action: "REIMBURSEMENT_ATTACHMENT_DELETED",
    entityType: "ReimbursementRequest",
    entityId: id,
    before: { fileName: attachment.fileName },
  });

  return NextResponse.json({ ok: true });
}
