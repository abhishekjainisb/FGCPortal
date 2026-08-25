/** Stacked proportion bar. Pure CSS — no chart library needed for this. */
export default function BudgetBar({
  segments,
}: {
  segments: { label: string; value: number; color: string }[];
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (total <= 0) {
    return <div className="h-2 w-full rounded-full bg-line" aria-hidden />;
  }
  return (
    <div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-line" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}>
        {segments.map((s, i) =>
          s.value > 0 ? (
            <div key={i} style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />
          ) : null
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((s, i) => (
          <span key={i} className="flex items-center gap-1.5 text-xs text-ink-500">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
