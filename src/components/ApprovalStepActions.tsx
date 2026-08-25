"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Button, Notice, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export default function ApprovalStepActions({ stepId, orgName }: { stepId: string; orgName: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (decision: "APPROVE" | "REJECT" | "RETURN") => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/approval-steps/${stepId}/act`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, comment: comment || undefined }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    const toastMsg =
      decision === "APPROVE" ? "Approved." : decision === "REJECT" ? "Rejected." : "Returned for revision.";
    showToast(toastMsg, decision === "APPROVE" ? "good" : decision === "REJECT" ? "bad" : "accent");
    router.refresh();
  };

  return (
    <Card className="border-brand-600 p-5">
      <div className="mb-1 font-semibold text-ink-900">Your decision, as {orgName}</div>
      <p className="mb-4 text-sm text-ink-500">
        Returning it sends it back to be edited and resubmitted. Rejecting ends it.
      </p>
      {error && (
        <div className="mb-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Add a comment (required if you're returning or rejecting, in practice)"
        rows={2}
        className={`${inputClass} mb-4`}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="good" disabled={busy} onClick={() => act("APPROVE")}>
          Approve
        </Button>
        <Button variant="warn" disabled={busy} onClick={() => act("RETURN")}>
          Return for revision
        </Button>
        <Button variant="bad" disabled={busy} onClick={() => act("REJECT")}>
          Reject
        </Button>
      </div>
    </Card>
  );
}
