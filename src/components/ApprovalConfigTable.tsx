"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Notice, inputClass, Button } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { useToast } from "@/components/Toast";

type Row = { id: string; thresholdMin: number; thresholdMax: number | null; active: boolean; tiers: string[] };

export default function ApprovalConfigTable({ rows, editable }: { rows: Row[]; editable: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<Record<string, { min: string; max: string }>>(
    Object.fromEntries(rows.map((r) => [r.id, { min: String(r.thresholdMin), max: r.thresholdMax === null ? "" : String(r.thresholdMax) }]))
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (id: string) => {
    setBusy(id); setError(null);
    const res = await fetch(`/api/admin/approval-config/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thresholdMin: draft[id].min, thresholdMax: draft[id].max === "" ? null : draft[id].max }),
    });
    const d = await res.json(); setBusy(null);
    if (!res.ok) return setError(d.error);
    showToast("Threshold band updated.", "good");
    router.refresh();
  };

  return (
    <div>
      {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="rounded-md border border-line p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {r.tiers.map((t, i) => (
                <span key={t} className="flex items-center gap-2">
                  {i > 0 && <span className="text-ink-400">→</span>}
                  <span className="rounded-md border border-line bg-[#fafafb] px-3 py-1.5 text-sm font-semibold text-ink-900">{t}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1.5 block text-xs text-ink-700">From (₹)</label>
                <input
                  disabled={!editable}
                  value={draft[r.id]?.min ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [r.id]: { ...d[r.id], min: e.target.value } }))}
                  className={`${inputClass} w-32 disabled:cursor-not-allowed disabled:opacity-60`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-ink-700">To (₹, blank = no limit)</label>
                <input
                  disabled={!editable}
                  value={draft[r.id]?.max ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [r.id]: { ...d[r.id], max: e.target.value } }))}
                  className={`${inputClass} w-40 disabled:cursor-not-allowed disabled:opacity-60`}
                  placeholder="no limit"
                />
              </div>
              {editable && (
                <Button variant="secondary" onClick={() => save(r.id)} disabled={busy === r.id}>
                  {busy === r.id ? "Saving…" : "Save"}
                </Button>
              )}
              <div className="pb-2.5 text-xs text-ink-400">
                Currently {fmtINR(r.thresholdMin)} – {r.thresholdMax === null ? "no limit" : fmtINR(r.thresholdMax)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
