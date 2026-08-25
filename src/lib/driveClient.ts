/**
 * GOOGLE DRIVE INTEGRATION (spec 5.3), + local dev-mode fallback.
 *
 * Same "flagged stand-in" pattern as src/lib/session.ts (auth) and
 * src/lib/mailer.ts (email): every file operation in the app goes through
 * the small set of functions below, so swapping in real Drive credentials
 * later touches nothing else.
 *
 * REAL MODE (set these three env vars):
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL      — from a GCP service account JSON key
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY — same key file's private_key (keep the \n's escaped)
 *   GOOGLE_DRIVE_PARENT_FOLDER_ID     — a Shared Drive folder ID the service
 *       account has Content Manager access to. This matters: a bare service
 *       account has NO personal Drive storage quota of its own, so files
 *       uploaded to "My Drive" under its own identity silently fail once
 *       quota is exhausted (usually immediately — the quota is ~0). It must
 *       be a Shared Drive (or a folder shared into one), which is an ISB
 *       Workspace admin action, not something this build session can do.
 *   Confirm these together with the SSO domain (session.ts) and mail sender
 *   (mailer.ts) — all three need the same ISB IT conversation.
 *
 * DEV-MODE FALLBACK (default, no env vars set): files are written to local
 * disk under LOCAL_UPLOAD_DIR. Nothing here is served statically — every
 * read goes through /api/events/[id]/attachments/[attachmentId] or
 * /api/reimbursements/[id]/attachments/[attachmentId], which re-check the
 * viewer's authority before streaming bytes back (spec 9.11 — sensitive
 * files like Spectrum Club attendance sheets don't get a bare public URL
 * either way, real Drive or not; see the comment on the Attachment model in
 * schema.prisma for why Drive's own link-sharing isn't relied on here).
 */
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), ".data", "uploads");

function driveConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY &&
      process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID
  );
}

// Lazily constructed — googleapis's JWT client isn't needed at all in dev
// mode, and importing it eagerly would mean every request pays for loading
// the auth library even when Drive is never configured.
async function getDriveClient() {
  const { google } = await import("googleapis");
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/drive"],
  });
  return google.drive({ version: "v3", auth });
}

export type UploadResult =
  | { storage: "DRIVE"; driveFileId: string; driveViewUrl: string }
  | { storage: "LOCAL_DEV"; localPath: string };

/**
 * Get (or lazily create) the Drive folder for an event's uploads. Returns
 * null in dev mode — there's no folder concept on local disk beyond the
 * event-id-namespaced directory each upload already writes into.
 */
export async function getOrCreateEventFolder(params: {
  existingFolderId: string | null;
  folderName: string;
}): Promise<{ folderId: string; folderUrl: string } | null> {
  if (!driveConfigured()) return null;
  if (params.existingFolderId) {
    return {
      folderId: params.existingFolderId,
      folderUrl: `https://drive.google.com/drive/folders/${params.existingFolderId}`,
    };
  }
  const drive = await getDriveClient();
  const parent = process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID;
  const res = await drive.files.create({
    requestBody: {
      name: params.folderName,
      mimeType: "application/vnd.google-apps.folder",
      parents: parent ? [parent] : undefined,
    },
    fields: "id",
    supportsAllDrives: true,
  });
  const folderId = res.data.id;
  if (!folderId) throw new Error("Drive folder creation returned no id");
  return { folderId, folderUrl: `https://drive.google.com/drive/folders/${folderId}` };
}

export async function uploadFile(params: {
  folderId: string | null; // null in dev mode
  namespace: string; // e.g. the eventId or reimbursementId, for local-disk grouping
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<UploadResult> {
  if (driveConfigured() && params.folderId) {
    const drive = await getDriveClient();
    const { Readable } = await import("stream");
    const res = await drive.files.create({
      requestBody: { name: params.fileName, parents: [params.folderId] },
      media: { mimeType: params.mimeType, body: Readable.from(params.buffer) },
      fields: "id, webViewLink",
      supportsAllDrives: true,
    });
    const driveFileId = res.data.id;
    if (!driveFileId) throw new Error("Drive upload returned no file id");
    // Deliberately NOT calling drive.permissions.create to share this
    // "anyone with the link" — see the Attachment model comment. The file
    // stays visible only to the service account (and anyone added to the
    // parent Shared Drive directly by ISB IT); the app's own proxy route is
    // the only intended read path.
    return {
      storage: "DRIVE",
      driveFileId,
      driveViewUrl: res.data.webViewLink ?? `https://drive.google.com/file/d/${driveFileId}/view`,
    };
  }

  // Local dev-mode fallback.
  const dir = path.join(LOCAL_UPLOAD_DIR, params.namespace);
  await fs.mkdir(dir, { recursive: true });
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storedName = `${randomUUID()}-${safeName}`;
  await fs.writeFile(path.join(dir, storedName), params.buffer);
  return { storage: "LOCAL_DEV", localPath: path.join(params.namespace, storedName) };
}

export async function readFileBytes(params: {
  storage: "DRIVE" | "LOCAL_DEV";
  driveFileId?: string | null;
  localPath?: string | null;
}): Promise<{ buffer: Buffer } | null> {
  if (params.storage === "DRIVE") {
    if (!params.driveFileId || !driveConfigured()) return null;
    const drive = await getDriveClient();
    const res = await drive.files.get(
      { fileId: params.driveFileId, alt: "media", supportsAllDrives: true },
      { responseType: "arraybuffer" }
    );
    return { buffer: Buffer.from(res.data as ArrayBuffer) };
  }
  if (!params.localPath) return null;
  try {
    const buffer = await fs.readFile(path.join(LOCAL_UPLOAD_DIR, params.localPath));
    return { buffer };
  } catch {
    return null;
  }
}

export async function deleteFile(params: {
  storage: "DRIVE" | "LOCAL_DEV";
  driveFileId?: string | null;
  localPath?: string | null;
}): Promise<void> {
  if (params.storage === "DRIVE") {
    if (!params.driveFileId || !driveConfigured()) return;
    const drive = await getDriveClient();
    await drive.files.delete({ fileId: params.driveFileId, supportsAllDrives: true }).catch(() => {});
    return;
  }
  if (!params.localPath) return;
  await fs.unlink(path.join(LOCAL_UPLOAD_DIR, params.localPath)).catch(() => {});
}

export function isDriveConfigured(): boolean {
  return driveConfigured();
}
