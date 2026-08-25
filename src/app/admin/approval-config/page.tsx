import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canViewAdminArea, canEditApprovalConfig } from "@/lib/permissions";
import { PageHeader, Panel, Notice } from "@/components/ui";
import ApprovalConfigTable from "@/components/ApprovalConfigTable";
import SlaConfigPanel from "@/components/SlaConfigPanel";
import { getAllSlaSettings } from "@/lib/sla";

export default async function ApprovalConfigPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v || !canViewAdminArea(v)) redirect("/");
  const editable = canEditApprovalConfig(v);

  const configs = await prisma.approvalChainConfig.findMany({
    include: { steps: { orderBy: { stepOrder: "asc" } } },
    orderBy: [{ requestType: "asc" }, { thresholdMin: "asc" }],
  });
  const rows = configs.map((c) => ({
    id: c.id,
    requestType: c.requestType,
    thresholdMin: c.thresholdMin,
    thresholdMax: c.thresholdMax,
    active: c.active,
    tiers: c.steps.map((s) => s.approverTierKey),
  }));
  const sla = await getAllSlaSettings();

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Settings"
        subtitle="Approval routing. Change a threshold here and it applies to the next submission — no deploy, no engineer."
      />
      {!editable && (
        <div className="mb-5">
          <Notice tone="accent">You can view this, but only a Super Admin can change it.</Notice>
        </div>
      )}
      <div className="space-y-5">
        <Panel title="Session approval — routed by estimated total">
          <ApprovalConfigTable rows={rows.filter((r) => r.requestType === "EVENT")} editable={editable} />
        </Panel>
        <Panel title="Reimbursement approval — every claim, any amount">
          <ApprovalConfigTable rows={rows.filter((r) => r.requestType === "REIMBURSEMENT")} editable={editable} />
          <p className="mt-4 text-xs text-ink-500">
            Reimbursements are deliberately not threshold-gated. The single band below covers every amount.
          </p>
        </Panel>
        <Panel title="How a tier becomes a person">
          <p className="text-sm text-ink-700">
            A tier below (FGC, ASA, CAPD) resolves to that organisation <strong>on the request&apos;s own campus</strong>.
            Anyone who is an active member of it can act on the step — there are no approver accounts to assign. If the
            organisation raising the request <em>is</em> the approver, that step is skipped, so FGC&apos;s own sessions go
            straight to ASA.
          </p>
        </Panel>
        <Panel title="Turnaround reminder (soft, non-blocking)">
          <SlaConfigPanel eventDays={sla.EVENT} reimbDays={sla.REIMBURSEMENT} editable={editable} />
        </Panel>
      </div>
    </div>
  );
}
