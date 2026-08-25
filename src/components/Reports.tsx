"use client";
import { useState, useMemo } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { fmtINR, fmtINRShort } from "@/lib/format";
import { Card, Panel, StatTile, PillGroup, Badge, EmptyState } from "@/components/ui";
import { CATEGORY_LABEL, CATEGORY_COLOR, CATEGORY_ORDER } from "@/lib/categories";
import type { ExpenseCategory } from "@/generated/prisma";

export type Payout = {
  eventId: string;
  eventTitle: string;
  org: string;
  campus: string;
  category: ExpenseCategory;
  month: string; // "2026-07"
  monthLabel: string; // "Jul"
  amount: number;
};
export type EventRow = {
  id: string;
  title: string;
  org: string;
  campus: string;
  expectedStudents: number | null;
  mode: string;
  speakerClass: string;
  budget: number;
  spent: number;
  status: string;
};
export type Kpis = {
  totalSpent: number;
  eventCount: number;
  pendingClaims: number;
  pendingClaimCount: number;
  allotted: number;
};

type Tab = "spend" | "events" | "club" ;
type Dim = "category" | "month" | "org";

const MONTHS = ["Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar"];

function ChartTip({ active, payload }: { active?: boolean; payload?: { value?: number; payload?: { label?: string } }[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 shadow-lg">
      <div className="text-xs font-semibold text-ink-900">{payload[0].payload?.label}</div>
      <div className="tabular text-sm text-ink-700">{fmtINR(payload[0].value ?? 0)}</div>
    </div>
  );
}

export default function Reports({
  payouts, events, kpis, campuses,
}: {
  payouts: Payout[];
  events: EventRow[];
  kpis: Kpis;
  campuses: string[];
}) {
  const [tab, setTab] = useState<Tab>("spend");
  const [campus, setCampus] = useState<string>("All");
  const [filter, setFilter] = useState<{ dim: Dim; value: string } | null>(null);

  const scoped = useMemo(
    () => (campus === "All" ? payouts : payouts.filter((p) => p.campus === campus)),
    [payouts, campus]
  );
  const filtered = useMemo(
    () => (filter ? scoped.filter((p) => String(p[filter.dim]) === filter.value) : scoped),
    [scoped, filter]
  );

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of scoped) m.set(p.category, (m.get(p.category) ?? 0) + p.amount);
    return CATEGORY_ORDER.filter((c) => m.has(c)).map((c) => ({
      key: c, label: CATEGORY_LABEL[c], value: m.get(c)!, color: CATEGORY_COLOR[c],
    })).sort((a, b) => b.value - a.value);
  }, [scoped]);

  const byMonth = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of scoped) m.set(p.monthLabel, (m.get(p.monthLabel) ?? 0) + p.amount);
    return MONTHS.filter((x) => m.has(x)).map((x) => ({ key: x, label: x, value: m.get(x)! }));
  }, [scoped]);

  const byOrg = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of scoped) m.set(p.org, (m.get(p.org) ?? 0) + p.amount);
    return Array.from(m, ([label, value]) => ({ key: label, label, value })).sort((a, b) => b.value - a.value);
  }, [scoped]);

  const maxCat = Math.max(1, ...byCategory.map((c) => c.value));
  const maxMonth = Math.max(1, ...byMonth.map((c) => c.value));
  const scopedTotal = scoped.reduce((s, p) => s + p.amount, 0);
  const scopedEvents = campus === "All" ? events : events.filter((e) => e.campus === campus);
  const avgCost = scopedEvents.length ? scopedTotal / scopedEvents.length : 0;
  const util = kpis.allotted > 0 ? Math.round((scopedTotal / kpis.allotted) * 100) : 0;

  const toggle = (dim: Dim, value: string) =>
    setFilter((f) => (f && f.dim === dim && f.value === value ? null : { dim, value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillGroup
          value={tab}
          onChange={(t) => { setTab(t); setFilter(null); }}
          options={[
            { value: "spend", label: "Spend overview" },
            { value: "events", label: "Events & attendance" },
            { value: "club", label: "By club" },
          ]}
        />
        <PillGroup
          value={campus}
          onChange={(c) => { setCampus(c); setFilter(null); }}
          options={[{ value: "All", label: "All campuses" }, ...campuses.map((c) => ({ value: c, label: c }))]}
        />
      </div>

      {tab === "spend" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Total spent" value={fmtINRShort(scopedTotal)} sub={`across ${scopedEvents.length} sessions`} />
            <StatTile label="Avg. cost per session" value={fmtINRShort(avgCost)} sub={`${scopedEvents.length} sessions total`} />
            <StatTile label="Pending reimbursements" value={fmtINRShort(kpis.pendingClaims)} sub={`${kpis.pendingClaimCount} claims in review`} />
            <StatTile label="Budget utilisation" value={`${util}%`} sub={`of ${fmtINRShort(kpis.allotted)} allotted`} />
          </div>

          {scoped.length === 0 ? (
            <Card><EmptyState>No spend recorded yet. Charts fill in once claims are paid.</EmptyState></Card>
          ) : (
            <>
              <Panel title="Spend by category">
                <p className="-mt-3 mb-4 text-xs text-ink-400">Click a row to filter everything below.</p>
                <div className="space-y-3.5">
                  {byCategory.map((c) => {
                    const on = filter?.dim === "category" && filter.value === c.key;
                    const dim = filter?.dim === "category" && !on;
                    return (
                      <button key={c.key} onClick={() => toggle("category", c.key)} className="block w-full text-left" aria-pressed={on}>
                        <div className="mb-1.5 flex items-baseline justify-between">
                          <span className={`text-sm ${on ? "font-bold text-ink-900" : "text-ink-700"}`}>{c.label}</span>
                          <span className="tabular text-sm font-semibold text-ink-900">{fmtINR(c.value)}</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-line-soft">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${(c.value / maxCat) * 100}%`, background: c.color, opacity: dim ? 0.3 : 1 }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Panel>

              <Panel title="Monthly spend trend">
                <p className="-mt-3 mb-4 text-xs text-ink-400">Click a bar to filter.</p>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={byMonth} margin={{ left: 4, right: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line-soft)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--color-ink-400)" }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v: number) => fmtINRShort(v)} tick={{ fontSize: 12, fill: "var(--color-ink-400)" }} axisLine={false} tickLine={false} width={56} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: "var(--color-accent-50)" }} />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]} cursor="pointer" onClick={(d) => { const k = (d as { key?: unknown })?.key; if (typeof k === "string") toggle("month", k); }}>
                      {byMonth.map((d) => (
                        <Cell
                          key={d.key}
                          fill={d.value >= maxMonth * 0.6 ? "var(--color-chart-1)" : "#bcd3ee"}
                          opacity={filter?.dim === "month" && filter.value !== d.key ? 0.35 : 1}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Panel>
            </>
          )}
        </>
      )}

      {tab === "club" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Share of spend by club">
            {byOrg.length === 0 ? (
              <EmptyState>Nothing spent yet.</EmptyState>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={byOrg} dataKey="value" nameKey="label" innerRadius={64} outerRadius={110} paddingAngle={2}
                    cursor="pointer" onClick={(d) => { const k = (d as { key?: unknown })?.key; if (typeof k === "string") toggle("org", k); }}
                  >
                    {byOrg.map((d, i) => (
                      <Cell
                        key={d.key}
                        fill={[ "#5b8dd0","#4a7fc1","#a86a2a","#c08b45","#6ba644","#4f9d7a","#2a5599","#8a8a94" ][i % 8]}
                        stroke="#fff" strokeWidth={2}
                        opacity={filter?.dim === "org" && filter.value !== d.key ? 0.3 : 1}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTip />} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Panel>
          <Panel title="Club totals">
            <div className="space-y-2">
              {byOrg.map((o) => (
                <button
                  key={o.key} onClick={() => toggle("org", o.key)}
                  className={`flex w-full items-center justify-between rounded-md border px-3 py-2.5 text-left text-sm transition ${
                    filter?.dim === "org" && filter.value === o.key ? "border-accent-500 bg-accent-50" : "border-line hover:bg-paper"
                  }`}
                >
                  <span className="text-ink-700">{o.label}</span>
                  <span className="tabular font-semibold text-ink-900">{fmtINR(o.value)}</span>
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === "events" && (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-400">
                  <th className="px-5 py-3 font-semibold">Session</th>
                  <th className="px-5 py-3 font-semibold">Club</th>
                  <th className="px-5 py-3 font-semibold">Mode</th>
                  <th className="px-5 py-3 text-right font-semibold">Expected</th>
                  <th className="px-5 py-3 text-right font-semibold">Budget</th>
                  <th className="px-5 py-3 text-right font-semibold">Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {scopedEvents.map((e) => (
                  <tr key={e.id} className="hover:bg-paper">
                    <td className="px-5 py-3 font-medium text-ink-900">{e.title}</td>
                    <td className="px-5 py-3 text-ink-700">{e.org}</td>
                    <td className="px-5 py-3"><Badge>{e.mode === "IN_PERSON" ? "In-person" : "Online"}</Badge></td>
                    <td className="tabular px-5 py-3 text-right text-ink-700">{e.expectedStudents ?? "—"}</td>
                    <td className="tabular px-5 py-3 text-right text-ink-700">{fmtINR(e.budget)}</td>
                    <td className={`tabular px-5 py-3 text-right font-semibold ${e.spent > e.budget ? "text-bad-700" : "text-ink-900"}`}>
                      {fmtINR(e.spent)}
                    </td>
                  </tr>
                ))}
                {scopedEvents.length === 0 && (
                  <tr><td colSpan={6}><EmptyState>No sessions yet.</EmptyState></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {filter && tab !== "events" && (
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div className="text-sm font-bold text-ink-900">
              {filtered.length} payout{filtered.length === 1 ? "" : "s"} ·{" "}
              {fmtINR(filtered.reduce((s, p) => s + p.amount, 0))}
            </div>
            <button onClick={() => setFilter(null)} className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink-700 hover:bg-paper">
              Clear filter
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <tbody className="divide-y divide-line-soft">
                {filtered.slice(0, 50).map((p, i) => (
                  <tr key={i} className="hover:bg-paper">
                    <td className="px-5 py-2.5 font-medium text-ink-900">{p.eventTitle}</td>
                    <td className="px-5 py-2.5 text-ink-500">{p.org}</td>
                    <td className="px-5 py-2.5"><Badge>{CATEGORY_LABEL[p.category]}</Badge></td>
                    <td className="px-5 py-2.5 text-ink-500">{p.monthLabel}</td>
                    <td className="tabular px-5 py-2.5 text-right font-semibold text-ink-900">{fmtINR(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
