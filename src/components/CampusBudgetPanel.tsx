"use client";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Panel, Button, Notice, inputClass, CampusChip, Badge, StatTile } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { useToast } from "@/components/Toast";

type Org = { id: string; name: string; type: string; allotted: number; approved: number; used: number; available: number };
type Pool = { masterBudget: number; allottedOut: number; pending: number };

export default function CampusBudgetPanel({
  campusId, campusName, pool, orgs, canEdit,
}: {
  campusId: string; campusName: string; pool: Pool; orgs: Org[]; canEdit: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [editingPool, setEditingPool] = useState(false);
  const [poolValue, setPoolValue] = useState(String(pool.masterBudget));
  const [openOrg, setOpenOrg] = useState<string | null>(null);
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savePool = async () => {
    setBusy(true); setError(null);
    const res = await fetch("/api/admin/pool", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campusId, masterBudget: poolValue }),
    });
    const d = await res.json(); setBusy(false);
    if (!res.ok) return setError(d.error);
    setEditingPool(false); showToast(`${campusName} pool updated to ${fmtINR(Number(poolValue))}.`, "good"); router.refresh();
  };

  const org = orgs.find((o) => o.id === openOrg);
  const n = Number(delta);
  // Mirrors the server's caps so the UI can explain the limit before you hit it.
  const cap = org ? (n > 0 ? pool.pending : org.available) : 0;
  const overCap = org && Number.isFinite(n) && n !== 0 && Math.abs(n) > cap;

  const saveAllotment = async () => {
    setBusy(true); setError(null);
    const res = await fetch("/api/admin/budgets", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orgId: openOrg, amount: delta, note }),
    });
    const d = await res.json(); setBusy(false);
    if (!res.ok) return setError(d.error);
    showToast(`${org?.name ?? "Allotment"} updated by ${n > 0 ? "+" : ""}${fmtINR(n)}.`, "good");
    setOpenOrg(null); setDelta(""); setNote(""); router.refresh();
  };

  const pct = pool.masterBudget > 0 ? (pool.allottedOut / pool.masterBudget) * 100 : 0;

  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <CampusChip name={campusName} />
        <span className="text-xs text-ink-400">own pool · own FGC · own ASA &amp; CAPD</span>
      </div>

      <Panel className="mb-4">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-sm text-ink-500">Still to allot</div>
            <div className="tabular text-4xl font-bold text-navy-800">{fmtINR(pool.pending)}</div>
            <div className="mt-1 text-sm text-ink-500">
              of {fmtINR(pool.masterBudget)} total · {fmtINR(pool.allottedOut)} already with clubs
            </div>
          </div>
          {canEdit && !editingPool && (
            <Button variant="secondary" onClick={() => setEditingPool(true)}>Change pool</Button>
          )}
        </div>

        {editingPool && (
          <div className="mb-5 rounded-md border border-line bg-paper p-4">
            <label className="mb-1.5 block text-sm text-ink-700">Total student-body budget for {campusName} (₹)</label>
            <div className="flex flex-wrap gap-2">
              <input type="number" min={0} value={poolValue} onChange={(e) => setPoolValue(e.target.value)} className={`${inputClass} max-w-xs`} />
              <Button onClick={savePool} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
              <Button variant="secondary" onClick={() => { setEditingPool(false); setError(null); }}>Cancel</Button>
            </div>
            <p className="mt-2 text-xs text-ink-400">Can&apos;t go below {fmtINR(pool.allottedOut)} — that&apos;s already allotted.</p>
          </div>
        )}

        <div className="h-3 w-full overflow-hidden rounded-full bg-line-soft">
          <div className="h-full rounded-full bg-navy-800 transition-all" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <div className="mt-2 flex justify-between text-xs text-ink-400">
          <span>{Math.round(pct)}% allotted to clubs</span>
          <span>{Math.round(100 - pct)}% unallotted</span>
        </div>

        {error && <div className="mt-4"><Notice tone="bad">{error}</Notice></div>}
      </Panel>

      <Card>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-400">
                <th className="px-5 py-3 font-semibold">Organisation</th>
                <th className="px-5 py-3 text-right font-semibold">Allotted</th>
                <th className="px-5 py-3 text-right font-semibold">Reserved</th>
                <th className="px-5 py-3 text-right font-semibold">Spent</th>
                <th className="px-5 py-3 text-right font-semibold">Available</th>
                {canEdit && <th className="px-5 py-3 font-semibold" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {orgs.map((o) => (
                <Fragment key={o.id}>
                  <tr className="hover:bg-paper">
                    <td className="px-5 py-3">
                      <div className="font-medium text-ink-900">{o.name}</div>
                      {o.type === "ADMIN_BODY" && <Badge tone="accent">Admin body</Badge>}
                    </td>
                    <td className="tabular px-5 py-3 text-right text-ink-700">{fmtINR(o.allotted)}</td>
                    <td className="tabular px-5 py-3 text-right text-ink-700">{fmtINR(o.approved)}</td>
                    <td className="tabular px-5 py-3 text-right text-ink-700">{fmtINR(o.used)}</td>
                    <td className="tabular px-5 py-3 text-right font-semibold text-ink-900">{fmtINR(o.available)}</td>
                    {canEdit && (
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => { setOpenOrg(openOrg === o.id ? null : o.id); setDelta(""); setNote(""); setError(null); }}
                          className="text-xs font-semibold text-accent-700 hover:underline"
                        >
                          {openOrg === o.id ? "Close" : "Adjust"}
                        </button>
                      </td>
                    )}
                  </tr>
                  {canEdit && openOrg === o.id && (
                    <tr key={`${o.id}-edit`} className="bg-paper">
                      <td colSpan={6} className="px-5 py-4">
                        <div className="flex flex-wrap items-end gap-3">
                          <div>
                            <label className="mb-1.5 block text-xs text-ink-700">Amount (+ to allot, − to take back)</label>
                            <input type="number" value={delta} onChange={(e) => setDelta(e.target.value)} className={`${inputClass} w-44`} placeholder="e.g. 25000" />
                          </div>
                          <div className="flex-1 min-w-[200px]">
                            <label className="mb-1.5 block text-xs text-ink-700">Note</label>
                            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} placeholder="Why this changed" />
                          </div>
                          <Button onClick={saveAllotment} disabled={busy || !!overCap || !delta}>
                            {busy ? "Saving…" : "Save"}
                          </Button>
                        </div>
                        <p className="mt-2.5 text-xs text-ink-500">
                          Can allot up to <strong>{fmtINR(pool.pending)}</strong> from the {campusName} pool · can take back up to{" "}
                          <strong>{fmtINR(o.available)}</strong> from {o.name} (the rest is reserved or already spent).
                        </p>
                        {overCap && (
                          <div className="mt-3">
                            <Notice tone="bad">
                              {n > 0
                                ? `Only ${fmtINR(pool.pending)} left unallotted in the pool.`
                                : `${o.name} has only ${fmtINR(o.available)} uncommitted.`}
                            </Notice>
                          </div>
                        )}
                        {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}
