"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, Field, inputClass, Button, Notice, Badge } from "@/components/ui";
import { useToast } from "@/components/Toast";

type ReportData = {
  memoObjective: string | null;
  memoDiscussion: string | null;
  memoOutcome: string | null;
  attendanceSheetLink: string | null;
  photosLink: string | null;
  recordingLink: string | null;
  driveFolderUrl: string | null;
} | null;

type AttachmentRow = {
  id: string;
  category: string;
  fileName: string;
  sizeBytes: number;
  uploadedByName: string;
  uploadedAt: string;
  storage: string;
};

const CATEGORY_LABEL: Record<string, string> = {
  ATTENDANCE_SHEET: "Attendance sheet",
  EVENT_PHOTO: "Photo",
  EVENT_RECORDING: "Recording",
  OTHER: "Other",
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EventReportPanel({
  eventId,
  canEdit,
  report,
  attachments,
}: {
  eventId: string;
  canEdit: boolean;
  report: ReportData;
  attachments: AttachmentRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);

  const [memoObjective, setMemoObjective] = useState(report?.memoObjective ?? "");
  const [memoDiscussion, setMemoDiscussion] = useState(report?.memoDiscussion ?? "");
  const [memoOutcome, setMemoOutcome] = useState(report?.memoOutcome ?? "");
  const [attendanceSheetLink, setAttendanceSheetLink] = useState(report?.attendanceSheetLink ?? "");
  const [photosLink, setPhotosLink] = useState(report?.photosLink ?? "");
  const [recordingLink, setRecordingLink] = useState(report?.recordingLink ?? "");
  const [category, setCategory] = useState("ATTENDANCE_SHEET");

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveMemo = async () => {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/events/${eventId}/report`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memoObjective, memoDiscussion, memoOutcome, attendanceSheetLink, photosLink, recordingLink }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "Couldn't save.");
    showToast("Post-event report saved.", "good");
    router.refresh();
  };

  const upload = async () => {
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    form.append("category", category);
    const res = await fetch(`/api/events/${eventId}/attachments`, { method: "POST", body: form });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) return setError(data.error ?? "Upload failed.");
    if (fileInput.current) fileInput.current.value = "";
    showToast(`"${data.fileName}" uploaded.`, "good");
    router.refresh();
  };

  const remove = async (attachmentId: string) => {
    const res = await fetch(`/api/events/${eventId}/attachments/${attachmentId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      return setError(data.error ?? "Couldn't remove that file.");
    }
    showToast("File removed.", "accent");
    router.refresh();
  };

  const grouped = attachments.reduce<Record<string, AttachmentRow[]>>((acc, a) => {
    (acc[a.category] ??= []).push(a);
    return acc;
  }, {});

  return (
    <Panel title="Post-event report">
      <p className="mb-4 -mt-1 text-sm text-ink-500">
        Auto-created from the approved session — editable at any time, since actuals often shift from the estimate
        (spec 5.3). {report?.driveFolderUrl && (
          <>
            Files live in{" "}
            <a href={report.driveFolderUrl} target="_blank" className="font-semibold text-accent-700 hover:underline">
              this Drive folder
            </a>
            .
          </>
        )}
      </p>

      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}

      <div className="space-y-4">
        <Field label="Objective">
          {canEdit ? (
            <textarea
              value={memoObjective}
              onChange={(e) => setMemoObjective(e.target.value)}
              rows={2}
              className={inputClass}
              placeholder="What was this session meant to achieve?"
            />
          ) : (
            <p className="text-sm text-ink-700">{memoObjective || "—"}</p>
          )}
        </Field>
        <Field label="Discussion">
          {canEdit ? (
            <textarea
              value={memoDiscussion}
              onChange={(e) => setMemoDiscussion(e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="What actually happened?"
            />
          ) : (
            <p className="text-sm text-ink-700">{memoDiscussion || "—"}</p>
          )}
        </Field>
        <Field label="Outcome">
          {canEdit ? (
            <textarea
              value={memoOutcome}
              onChange={(e) => setMemoOutcome(e.target.value)}
              rows={2}
              className={inputClass}
              placeholder="What was the result?"
            />
          ) : (
            <p className="text-sm text-ink-700">{memoOutcome || "—"}</p>
          )}
        </Field>

        {canEdit && (
          <div className="grid gap-4 border-t border-line-soft pt-4 md:grid-cols-3">
            <Field label="Attendance sheet link" hint="Optional if you're uploading the file below instead.">
              <input value={attendanceSheetLink} onChange={(e) => setAttendanceSheetLink(e.target.value)} className={inputClass} placeholder="Paste a link" />
            </Field>
            <Field label="Photos link" hint="Optional if uploading photos below.">
              <input value={photosLink} onChange={(e) => setPhotosLink(e.target.value)} className={inputClass} placeholder="Paste a link" />
            </Field>
            <Field label="Recording link" hint="Recordings are usually too large to upload — paste a link.">
              <input value={recordingLink} onChange={(e) => setRecordingLink(e.target.value)} className={inputClass} placeholder="Paste a link" />
            </Field>
          </div>
        )}

        {canEdit && (
          <div className="flex justify-end">
            <Button variant="secondary" onClick={saveMemo} disabled={saving}>
              {saving ? "Saving…" : "Save report"}
            </Button>
          </div>
        )}
      </div>

      <div className="mt-6 border-t border-line-soft pt-5">
        <h3 className="mb-3 text-sm font-bold text-ink-900">Files</h3>

        {Object.keys(grouped).length === 0 && <p className="text-sm text-ink-400">No files uploaded yet.</p>}

        {Object.entries(grouped).map(([cat, rows]) => (
          <div key={cat} className="mb-4">
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-400">{CATEGORY_LABEL[cat] ?? cat}</div>
            <ul className="space-y-1.5">
              {rows.map((a) => (
                <li key={a.id} className="flex items-center justify-between rounded-md border border-line px-3 py-2 text-sm">
                  <a
                    href={`/api/events/${eventId}/attachments/${a.id}`}
                    target="_blank"
                    className="truncate font-semibold text-accent-700 hover:underline"
                  >
                    {a.fileName}
                  </a>
                  <div className="flex shrink-0 items-center gap-3 text-ink-400">
                    <span>{fmtBytes(a.sizeBytes)}</span>
                    <Badge tone={a.storage === "DRIVE" ? "good" : "neutral"}>{a.storage === "DRIVE" ? "Drive" : "local dev"}</Badge>
                    {canEdit && (
                      <button onClick={() => remove(a.id)} className="font-semibold text-bad-700 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}

        {canEdit && (
          <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line-soft pt-4">
            <div className="w-48">
              <Field label="Category">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                  <option value="ATTENDANCE_SHEET">Attendance sheet</option>
                  <option value="EVENT_PHOTO">Photo</option>
                  <option value="OTHER">Other</option>
                </select>
              </Field>
            </div>
            <input ref={fileInput} type="file" className="text-sm" />
            <Button variant="secondary" onClick={upload} disabled={uploading}>
              {uploading ? "Uploading…" : "Upload"}
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}
