import { Badge } from "@/components/ui";
import { stepTone } from "@/lib/status";

type Step = {
  id: string;
  stepOrder: number;
  status: string;
  comment: string | null;
  actedAt: Date | null;
  approverOrg: { name: string };
  actor: { name: string } | null;
};

export default function ApprovalChainView({ steps, note }: { steps: Step[]; note?: string }) {
  if (steps.length === 0) {
    return (
      <p className="text-sm text-ink-500">
        No approval was needed — the organisation that raised this is the only approver at this amount.
      </p>
    );
  }
  return (
    <div>
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3">
            <div className="min-w-0">
              <div className="font-semibold text-ink-900">
                <span className="mr-2 text-ink-400">{s.stepOrder}</span>
                {s.approverOrg.name}
              </div>
              <div className="text-sm text-ink-500">
                {s.actor ? (
                  <>
                    {s.actor.name}
                    {s.actedAt && ` · ${s.actedAt.toLocaleDateString("en-IN")}`}
                  </>
                ) : (
                  "Any member of this organisation can act"
                )}
              </div>
              {s.comment && <div className="mt-1 text-sm italic text-ink-700">&ldquo;{s.comment}&rdquo;</div>}
            </div>
            <Badge tone={stepTone[s.status]}>{s.status.toLowerCase()}</Badge>
          </li>
        ))}
      </ol>
      {note && <p className="mt-3 text-xs text-ink-400">{note}</p>}
    </div>
  );
}
