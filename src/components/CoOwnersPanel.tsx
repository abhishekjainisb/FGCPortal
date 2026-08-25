"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, Badge, Button, Notice } from "@/components/ui";
import { coOwnerTone } from "@/lib/status";
import { useToast } from "@/components/Toast";

export type CoOwnerRow = {
  id: string;
  orgName: string;
  sharePercentage: number;
  acceptanceStatus: string;
  canRespond: boolean; // viewer holds LC+ in this org
};

export default function CoOwnersPanel({
  eventId,
  leadOrgName,
  leadShare,
  coOwners,
  eventStatus,
}: {
  eventId: string;
  leadOrgName: string;
  leadShare: number;
  coOwners: CoOwnerRow[];
  eventStatus: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const respond = async (coOwnerId: string, decision: "ACCEPT" | "DECLINE") => {
    setBusyId(coOwnerId);
    setError(null);
    const res = await fetch(`/api/events/${eventId}/coowners/${coOwnerId}/act`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json();
    setBusyId(null);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    showToast(
      decision === "ACCEPT"
        ? data.eventStatus === "PENDING_COOWNER_ACCEPTANCE"
          ? "Accepted — waiting on the remaining co-owner(s)."
          : "Accepted — this event now has its full approval chain."
        : "Declined. The event has gone back to the submitter for revision.",
      decision === "ACCEPT" ? "good" : "accent"
    );
    router.refresh();
  };

  return (
    <Panel title="Co-owners">
      {eventStatus === "PENDING_COOWNER_ACCEPTANCE" && (
        <p className="mb-4 -mt-1 text-sm text-ink-500">
          This event doesn&apos;t enter the approval chain until every co-owner below has accepted its share.
        </p>
      )}
      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-md bg-paper px-4 py-3 text-sm">
          <span className="font-semibold text-ink-900">{leadOrgName} (lead)</span>
          <span className="tabular text-ink-500">{leadShare.toFixed(1)}%</span>
        </div>
        {coOwners.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-4 py-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-ink-900">{c.orgName}</span>
              <span className="tabular text-ink-500">{c.sharePercentage.toFixed(1)}%</span>
              <Badge tone={coOwnerTone[c.acceptanceStatus]}>{c.acceptanceStatus.toLowerCase()}</Badge>
            </div>
            {c.canRespond && c.acceptanceStatus === "PENDING" && eventStatus === "PENDING_COOWNER_ACCEPTANCE" && (
              <div className="flex gap-2">
                <Button variant="good" onClick={() => respond(c.id, "ACCEPT")} disabled={busyId === c.id}>
                  Accept
                </Button>
                <Button variant="bad" onClick={() => respond(c.id, "DECLINE")} disabled={busyId === c.id}>
                  Decline
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
