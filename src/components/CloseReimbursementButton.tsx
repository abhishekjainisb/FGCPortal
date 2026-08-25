"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Button, Notice } from "@/components/ui";
import { useToast } from "@/components/Toast";

export default function CloseReimbursementButton({ reimbursementId }: { reimbursementId: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/reimbursements/${reimbursementId}/close`, { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    showToast("Marked paid. Reserved funds moved to spend.", "good");
    router.refresh();
  };

  return (
    <Card className="p-5">
      <div className="mb-1 font-bold text-ink-900">Approved — waiting on Finance</div>
      <p className="mb-4 text-sm text-ink-500">
        Finance sits outside this system. Once they confirm the transfer to you, mark it paid here — that moves the
        money from reserved into spend. Nothing verifies the transfer independently.
      </p>
      {error && (
        <div className="mb-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      <Button variant="good" disabled={busy} onClick={close}>
        {busy ? "Marking paid…" : "Mark paid"}
      </Button>
    </Card>
  );
}
