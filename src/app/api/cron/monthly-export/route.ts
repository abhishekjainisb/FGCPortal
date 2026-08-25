import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildExportWorkbook } from "@/lib/exportWorkbook";
import { uploadFile, isDriveConfigured } from "@/lib/driveClient";

/**
 * Recurring counterpart to the on-demand export (spec Section 10: "a cron
 * job (monthly) plus an on-demand endpoint"). This route does the work;
 * something outside the app has to actually call it on a schedule, since
 * the hosting platform is still an open question (spec 9.12) and this
 * build session can't provision infrastructure. Two ways to wire it up,
 * documented in the README:
 *
 *   1. Any HTTP-capable scheduler (Vercel Cron — see vercel.json in this
 *      repo, cron-job.org, a GitHub Actions scheduled workflow, or a plain
 *      `curl` line in a traditional crontab) hits this URL once a month
 *      with the bearer token below.
 *   2. `scripts/run-scheduled-export.ts` calls the same buildExportWorkbook()
 *      directly (no HTTP, no running server required) for a traditional
 *      cron/systemd-timer setup on a self-hosted box.
 *
 * Auth is a single shared secret (CRON_SECRET), not a User session — there
 * is no logged-in person on the other end of a cron job. This deliberately
 * fails CLOSED: if CRON_SECRET isn't set, the route refuses to run at all
 * rather than silently operating unauthenticated.
 */
export async function POST(req: NextRequest) {
  return handle(req);
}
export async function GET(req: NextRequest) {
  // GET is accepted too — some hosted schedulers (and a plain browser test)
  // only issue GET requests. The action is idempotent-ish (it just adds
  // another snapshot row), so allowing GET here is a pragmatic trade, not a
  // REST purity violation with real consequences.
  return handle(req);
}

async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not set. Set it in .env before pointing a scheduler at this endpoint — see README." },
      { status: 501 }
    );
  }

  const header = req.headers.get("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const queryToken = req.nextUrl.searchParams.get("token");
  if (bearer !== secret && queryToken !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const buffer = await buildExportWorkbook(null); // unscoped — every campus, same as Super Admin's on-demand export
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

  return NextResponse.json({ ok: true, snapshotId: snapshot.id, fileName, storage: result.storage, fileLink });
}
