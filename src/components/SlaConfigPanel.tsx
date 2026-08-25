"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export default function SlaConfigPanel({
  eventDays,
  reimbDays,
  editable,
}: {
  eventDays: number;
  reimbDays: number;
  editable: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [event, setEvent] = useState(String(eventDays));
  const [reimb, setReimb] = useState(String(reimbDays));
  const [busy, setBusy] = useState<"EVENT" | "REIMBURSEMENT" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (requestType: "EVENT" | "REIMBURSEMENT", value: string) => {
    setBusy(requestType);
    setError(null);
    const res = await fetch("/api/admin/sla-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestType, reminderDays: value }),
    });
    const data = await res.json();
    setBusy(null);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    showToast(`${requestType === "EVENT" ? "Event" : "Reimbursement"} reminder threshold updated to ${value} day(s).`, "good");
    router.refresh();
  };

  return (
    <div>
      <p className="mb-4 -mt-1 text-sm text-ink-500">
        Soft only — a request sitting at an approval step longer than this gets a visual flag on the list and
        detail pages. It never blocks approval, never auto-escalates, and never sends anything. Purely "someone
        should look at this."
      </p>
      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-sm text-ink-700">Session approvals — flag after (days)</label>
            <input
              type="number"
              min={1}
              max={90}
              disabled={!editable}
              value={event}
              onChange={(e) => setEvent(e.target.value)}
              className={`${inputClass} w-32 disabled:cursor-not-allowed disabled:opacity-60`}
            />
          </div>
          {editable && (
            <Button variant="secondary" disabled={busy === "EVENT"} onClick={() => save("EVENT", event)}>
              {busy === "EVENT" ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-sm text-ink-700">Reimbursement approvals — flag after (days)</label>
            <input
              type="number"
              min={1}
              max={90}
              disabled={!editable}
              value={reimb}
              onChange={(e) => setReimb(e.target.value)}
              className={`${inputClass} w-32 disabled:cursor-not-allowed disabled:opacity-60`}
            />
          </div>
          {editable && (
            <Button variant="secondary" disabled={busy === "REIMBURSEMENT"} onClick={() => save("REIMBURSEMENT", reimb)}>
              {busy === "REIMBURSEMENT" ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
