"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, Button, Notice, Badge } from "@/components/ui";
import { useToast } from "@/components/Toast";

type AttachmentRow = {
  id: string;
  fileName: string;
  sizeBytes: number;
  uploadedByName: string;
  storage: string;
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Direct-to-Drive receipt upload (Phase 2) — sits alongside the manual
 * `receiptLink` field collected at submission, rather than replacing it.
 */
export default function ReimbursementAttachments({
  reimbursementId,
  canManage,
  attachments,
}: {
  reimbursementId: string;
  canManage: boolean;
  attachments: AttachmentRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`/api/reimbursements/${reimbursementId}/attachments`, { method: "POST", body: form });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) return setError(data.error ?? "Upload failed.");
    if (fileInput.current) fileInput.current.value = "";
    showToast(`"${data.fileName}" uploaded.`, "good");
    router.refresh();
  };

  const remove = async (attachmentId: string) => {
    const res = await fetch(`/api/reimbursements/${reimbursementId}/attachments/${attachmentId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      return setError(data.error ?? "Couldn't remove that file.");
    }
    showToast("File removed.", "accent");
    router.refresh();
  };

  if (!canManage && attachments.length === 0) return null;

  return (
    <Panel title="Receipt uploads">
      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      {attachments.length === 0 ? (
        <p className="text-sm text-ink-400">No files uploaded — the pasted receipt link above is all that&apos;s on file.</p>
      ) : (
        <ul className="space-y-1.5">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded-md border border-line px-3 py-2 text-sm">
              <a
                href={`/api/reimbursements/${reimbursementId}/attachments/${a.id}`}
                target="_blank"
                className="truncate font-semibold text-accent-700 hover:underline"
              >
                {a.fileName}
              </a>
              <div className="flex shrink-0 items-center gap-3 text-ink-400">
                <span>{fmtBytes(a.sizeBytes)}</span>
                <Badge tone={a.storage === "DRIVE" ? "good" : "neutral"}>{a.storage === "DRIVE" ? "Drive" : "local dev"}</Badge>
                {canManage && (
                  <button onClick={() => remove(a.id)} className="font-semibold text-bad-700 hover:underline">
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-soft pt-4">
          <input ref={fileInput} type="file" className="text-sm" />
          <Button variant="secondary" onClick={upload} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload receipt"}
          </Button>
        </div>
      )}
    </Panel>
  );
}
