import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canSubmitFor } from "@/lib/permissions";
import { getBalancesForOrgs } from "@/lib/budgetLedger";
import { PageHeader, Card, Notice } from "@/components/ui";
import NewEventForm from "../../new/NewEventForm";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const e = await prisma.event.findUnique({
    where: { id },
    include: { leadOrg: { include: { campus: true } }, coOwners: true },
  });
  if (!e) notFound();

  if (e.status !== "RETURNED_FOR_REVISION") {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Card className="p-6">
          <Notice tone="warn">This event isn&apos;t awaiting revision, so there&apos;s nothing to edit.</Notice>
        </Card>
      </div>
    );
  }
  if (!canSubmitFor(v, e.leadOrgId)) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Card className="p-6">
          <Notice tone="bad">You don&apos;t have permission to edit this event.</Notice>
        </Card>
      </div>
    );
  }

  const balances = await getBalancesForOrgs([e.leadOrgId]);
  const bands = await prisma.approvalChainConfig.findMany({
    where: { requestType: "EVENT", active: true },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
    orderBy: { thresholdMin: "asc" },
  });
  const allOrgs = await prisma.organisation.findMany({
    where: { type: { in: ["GSB_COUNCIL", "PROFESSIONAL_CLUB", "SOCIAL_CLUB"] } },
    include: { campus: true },
    orderBy: [{ campus: { name: "asc" } }, { name: "asc" }],
  });

  const toLocalInput = (d: Date | null) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <PageHeader
        title="Update & resubmit"
        subtitle="This was returned for revision. Fix the details below and resubmit — the approval chain is recomputed from the revised amount."
      />
      <NewEventForm
        formMode="edit"
        eventId={e.id}
        orgs={[
          {
            id: e.leadOrgId,
            name: e.leadOrg.name,
            campus: e.leadOrg.campus.name,
            available: balances[e.leadOrgId].available,
            tierKey: e.leadOrg.approvalTierKey,
          },
        ]}
        bands={bands.map((b) => ({ min: b.thresholdMin, max: b.thresholdMax, tiers: b.steps.map((s) => s.approverTierKey) }))}
        allOrgs={allOrgs.map((o) => ({ id: o.id, name: o.name, campus: o.campus.name }))}
        initial={{
          sessionTitle: e.sessionTitle,
          agenda: e.agenda,
          campusScope: e.campusScope,
          mode: e.mode,
          sessionAt: toLocalInput(e.sessionAt),
          expectedStudents: e.expectedStudents ? String(e.expectedStudents) : "",
          registrationLink: e.registrationLink ?? "",
          draftInviteEmail: e.draftInviteEmail ?? "",
          speakerName: e.speakerName ?? "",
          speakerDesignation: e.speakerDesignation ?? "",
          speakerClass: e.speakerClass,
          speakerRequirements: e.speakerRequirements ?? "",
          budget: {
            budgetAirfare: String(e.budgetAirfare || ""),
            budgetAccommodation: String(e.budgetAccommodation || ""),
            budgetGifts: String(e.budgetGifts || ""),
            budgetFnb: String(e.budgetFnb || ""),
            budgetAv: String(e.budgetAv || ""),
          },
          budgetAdditional: e.budgetAdditional ? String(e.budgetAdditional) : "",
          budgetAdditionalNote: e.budgetAdditionalNote ?? "",
          isMultiClub: e.isMultiClub,
          coOwners: e.coOwners.map((c) => ({ orgId: c.orgId, sharePercentage: String(c.sharePercentage) })),
        }}
      />
    </div>
  );
}
