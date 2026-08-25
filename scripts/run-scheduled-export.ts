/**
 * Standalone scheduled-export runner — no running Next.js server or HTTP
 * round trip required. For a traditional crontab or systemd timer on
 * self-hosted infrastructure (as opposed to Vercel Cron hitting
 * /api/cron/monthly-export over HTTP — see vercel.json and the README for
 * that path instead).
 *
 * Usage (once a month, e.g. 2am on the 1st):
 *   0 2 1 * * cd /path/to/isb-portal && npx tsx scripts/run-scheduled-export.ts >> /var/log/isb-export.log 2>&1
 *
 * Requires the same .env this app already reads (DATABASE_URL, and
 * optionally the GOOGLE_SERVICE_ACCOUNT_* / GOOGLE_DRIVE_PARENT_FOLDER_ID
 * vars — falls back to writing under .data/uploads/scheduled-exports/ if
 * those aren't set, exactly like the HTTP route does).
 */
import "dotenv/config";
import { buildExportWorkbook } from "../src/lib/exportWorkbook";
import { uploadFile, isDriveConfigured } from "../src/lib/driveClient";
import { prisma } from "../src/lib/prisma";

async function main() {
  console.log(`[${new Date().toISOString()}] Building export workbook…`);
  const buffer = await buildExportWorkbook(null);
  const fileName = `isb-club-budgets-${new Date().toISOString().slice(0, 10)}.xlsx`;

  const result = await uploadFile({
    folderId: isDriveConfigured() ? process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID ?? null : null,
    namespace: "scheduled-exports",
    fileName,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer,
  });

  const fileLink =
    result.storage === "DRIVE" ? result.driveViewUrl : `local dev-mode file: .data/uploads/${result.localPath}`;

  const snapshot = await prisma.exportSnapshot.create({
    data: { triggeredBy: "SCHEDULED", fileLink },
  });

  console.log(`[${new Date().toISOString()}] Done. Snapshot ${snapshot.id} — ${fileLink}`);
}

main()
  .catch((e) => {
    console.error("Scheduled export failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
