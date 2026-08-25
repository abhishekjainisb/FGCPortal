"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { useToast } from "@/components/Toast";

export default function CloseEventButton({ eventId, residual }: { eventId: string; residual: number }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/events/${eventId}/close`, { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    showToast(residual > 0 ? `Session closed. ${fmtINR(residual)} released back to budget.` : "Session closed.", "good");
    router.refresh();
  };

  return (
    <div>
      <Button variant="secondary" disabled={busy} onClick={close}>
        {busy ? "Closing…" : residual > 0 ? `Close session & release ${fmtINR(residual)}` : "Close session"}
      </Button>
      {error && (
        <div className="mt-2 max-w-md">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
    </div>
  );
}
