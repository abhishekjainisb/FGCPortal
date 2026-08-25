import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/requireUser";
import { canSubmitFor } from "@/lib/permissions";
import { getOrCreateEventFolder, uploadFile } from "@/lib/driveClient";
import { writeAudit } from "@/lib/audit";

const VALID_CATEGORIES = ["ATTENDANCE_SHEET", "EVENT_PHOTO", "EVENT_RECORDING", "OTHER"];
const MAX_BYTES = 25 * 1024 * 1024; // 25MB — generous for a photo/PDF, not for raw video (use a link for that)

/**
 * Upload a post-event file (spec 5.3: "all uploaded material is pushed to a
 * dedicated Google Drive folder per event"). Restricted to the lead org's
 * submitters, same as the report text fields — the lead owns reporting.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  if (!v) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const event = await prisma.event.findUnique({ where: { id }, include: { report: true } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (event.status !== "APPROVED" && event.status !== "CLOSED") {
    return NextResponse.json({ error: "Files can only be attached once a session is approved." }, { status: 400 });
  }
  if (!canSubmitFor(v, event.leadOrgId)) {
    return NextResponse.json({ error: "Only the lead organisation's submitters can upload here." }, { status: 403 });
  }

  const form = await req.formData();
  const file = form.get("file");
  const category = String(form.get("category") ?? "");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file provided." }, { status: 400 });
  if (!VALID_CATEGORIES.includes(category)) {
    return NextResponse.json({ error: "Invalid attachment category." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is too large (25MB limit). For recordings, paste a link instead." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Folder is created lazily on first upload and reused after that.
  const folder = await getOrCreateEventFolder({
    existingFolderId: event.report?.driveFolderId ?? null,
    folderName: `${event.sessionTitle} (${event.id.slice(0, 8)})`,
  });
  if (folder && folder.folderId !== event.report?.driveFolderId) {
    await prisma.eventReport.upsert({
      where: { eventId: id },
      create: { eventId: id, driveFolderId: folder.folderId, driveFolderUrl: folder.folderUrl },
      update: { driveFolderId: folder.folderId, driveFolderUrl: folder.folderUrl },
    });
  }

  const result = await uploadFile({
    folderId: folder?.folderId ?? null,
    namespace: `event-${id}`,
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    buffer,
  });

  const attachment = await prisma.attachment.create({
    data: {
      category: category as never,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      storage: result.storage,
      driveFileId: result.storage === "DRIVE" ? result.driveFileId : null,
      driveViewUrl: result.storage === "DRIVE" ? result.driveViewUrl : null,
      localPath: result.storage === "LOCAL_DEV" ? result.localPath : null,
      eventId: id,
      uploadedById: v.userId,
    },
  });

  await writeAudit({
    actorId: v.userId,
    action: "EVENT_ATTACHMENT_UPLOADED",
    entityType: "Event",
    entityId: id,
    after: { fileName: file.name, category, storage: result.storage },
  });

  return NextResponse.json({
    id: attachment.id,
    fileName: attachment.fileName,
    category: attachment.category,
    sizeBytes: attachment.sizeBytes,
    storage: attachment.storage,
    uploadedAt: attachment.uploadedAt,
  });
}
