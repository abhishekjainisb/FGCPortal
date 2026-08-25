import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, submittableOrgIds } from "@/lib/permissions";
import { getEventClaimPosition } from "@/lib/budgetLedger";
import { getEventParticipants } from "@/lib/eventParticipants";
import { PageHeader, Card, Notice } from "@/components/ui";
import NewReimbursementForm from "./NewReimbursementForm";

export default async function NewReimbursementPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const { eventId } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const ids = submittableOrgIds(v);
  if (ids.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-8">
        <Card className="p-6">
          <Notice tone="warn">You need to be an LC or above in an organisation to file a claim.</Notice>
        </Card>
      </div>
    );
  }

  // Every APPROVED event where at least one org I can submit for is a
  // participant — lead OR an accepted co-owner (spec 5.5: "each
  // participating club can independently file its own reimbursement
  // claim"). Phase 1 only ever offered leadOrgId events.
  const candidateEvents = await prisma.event.findMany({
    where: {
      status: "APPROVED",
      OR: [{ leadOrgId: { in: ids } }, { coOwners: { some: { orgId: { in: ids }, acceptanceStatus: "ACCEPTED" } } }],
    },
    include: { leadOrg: true },
    orderBy: { createdAt: "desc" },
  });

  const opts = await Promise.all(
    candidateEvents.map(async (e) => {
      const participants = await getEventParticipants(e.id);
      // The orgs on this event that I can BOTH submit for AND are actually
      // a real participant — usually exactly one, but nothing stops a
      // person from holding an LC role in two clubs that both happen to be
      // on the same event.
      const myEligibleOrgIds = participants.filter((p) => ids.includes(p.orgId)).map((p) => p.orgId);
      const orgOptions = await Promise.all(
        myEligibleOrgIds.map(async (orgId) => {
          const org = await prisma.organisation.findUnique({ where: { id: orgId } });
          const pos = await getEventClaimPosition(e.id, orgId);
          return { orgId, orgName: org!.name, approvedBudget: pos.approvedBudget, claimedSoFar: pos.claimed };
        })
      );
      return { id: e.id, title: e.sessionTitle, isMultiClub: e.isMultiClub, orgOptions };
    })
  );

  const bands = await prisma.approvalChainConfig.findMany({
    where: { requestType: "REIMBURSEMENT", active: true },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <PageHeader title="Reimbursement" subtitle="Claim against an approved session. Every claim goes through the full chain." />
      <NewReimbursementForm
        events={opts}
        initialEventId={eventId}
        bands={bands.map((b) => ({ min: b.thresholdMin, max: b.thresholdMax, tiers: b.steps.map((s) => s.approverTierKey) }))}
      />
    </div>
  );
}
