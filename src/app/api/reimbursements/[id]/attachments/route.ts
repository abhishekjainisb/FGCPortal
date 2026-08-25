import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { getOrCreateEventFolder, uploadFile } from "@/lib/driveClient";
import { writeAudit } from "@/lib/audit";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Direct-to-Drive receipt upload — the thing NewReimbursementForm.tsx's own
 * hint already promised back in Phase 1 ("Direct upload lands with the
 * Drive integration in Phase 2"). `receiptLink` stays as a manual-paste
 * fallback; this is the actual upload path.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const r = await prisma.reimbursementRequest.findUnique({
    where: { id },
    include: { event: { include: { report: true } } },
  });
  if (!r) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (!canSubmitFor(v, r.orgId)) {
    return NextResponse.json({ error: "Only the filing organisation's submitters can attach receipts." }, { status: 403 });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file provided." }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is too large (25MB limit)." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Receipts share the same per-event Drive folder as the post-event report
  // uploads, rather than getting their own — one folder per event keeps
  // book-keeping in one place, which is the whole point of spec 5.3.
  const folder = await getOrCreateEventFolder({
    existingFolderId: r.event.report?.driveFolderId ?? null,
    folderName: `${r.event.sessionTitle} (${r.event.id.slice(0, 8)})`,
  });
  if (folder && folder.folderId !== r.event.report?.driveFolderId) {
    await prisma.eventReport.upsert({
      where: { eventId: r.eventId },
      create: { eventId: r.eventId, driveFolderId: folder.folderId, driveFolderUrl: folder.folderUrl },
      update: { driveFolderId: folder.folderId, driveFolderUrl: folder.folderUrl },
    });
  }

  const result = await uploadFile({
    folderId: folder?.folderId ?? null,
    namespace: `reimbursement-${id}`,
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    buffer,
  });

  const attachment = await prisma.attachment.create({
    data: {
      category: "RECEIPT",
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      storage: result.storage,
      driveFileId: result.storage === "DRIVE" ? result.driveFileId : null,
      driveViewUrl: result.storage === "DRIVE" ? result.driveViewUrl : null,
      localPath: result.storage === "LOCAL_DEV" ? result.localPath : null,
      reimbursementId: id,
      uploadedById: v.userId,
    },
  });

  await writeAudit({
    actorId: v.userId,
    action: "REIMBURSEMENT_ATTACHMENT_UPLOADED",
    entityType: "ReimbursementRequest",
    entityId: id,
    after: { fileName: file.name, storage: result.storage },
  });

  return NextResponse.json({
    id: attachment.id,
    fileName: attachment.fileName,
    sizeBytes: attachment.sizeBytes,
    storage: attachment.storage,
    uploadedAt: attachment.uploadedAt,
  });
}
