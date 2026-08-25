import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, submittableOrgIds } from "@/lib/permissions";
import { getBalancesForOrgs } from "@/lib/budgetLedger";
import { PageHeader, Card, Notice } from "@/components/ui";
import NewEventForm from "./NewEventForm";

export default async function NewEventPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const ids = submittableOrgIds(v);
  if (ids.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Card className="p-6">
          <Notice tone="warn">
            You need to be an LC, VP, President or Director in an organisation to raise an event.
          </Notice>
        </Card>
      </div>
    );
  }

  const orgs = await prisma.organisation.findMany({
    where: { id: { in: ids } },
    include: { campus: true },
    orderBy: { name: "asc" },
  });
  const balances = await getBalancesForOrgs(ids);

  // Co-owner picker (spec 5.5): every actual club, either campus — ASA/CAPD
  // are admin bodies, not clubs, so they're excluded from the list of things
  // that can be invited to co-host a session.
  const allOrgs = await prisma.organisation.findMany({
    where: { type: { in: ["GSB_COUNCIL", "PROFESSIONAL_CLUB", "SOCIAL_CLUB"] } },
    include: { campus: true },
    orderBy: [{ campus: { name: "asc" } }, { name: "asc" }],
  });

  // Show the live chain rules so people can see why a number triggers CAPD.
  const bands = await prisma.approvalChainConfig.findMany({
    where: { requestType: "EVENT", active: true },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
    orderBy: { thresholdMin: "asc" },
  });

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <PageHeader title="Raise an event" subtitle="This reserves budget once it's approved — it doesn't spend it." />
      <NewEventForm
        orgs={orgs.map((o) => ({
          id: o.id,
          name: o.name,
          campus: o.campus.name,
          available: balances[o.id].available,
          isApprovalBody: o.approvalTierKey !== null,
          tierKey: o.approvalTierKey,
        }))}
        allOrgs={allOrgs.map((o) => ({ id: o.id, name: o.name, campus: o.campus.name }))}
        bands={bands.map((b) => ({
          min: b.thresholdMin,
          max: b.thresholdMax,
          tiers: b.steps.map((s) => s.approverTierKey),
        }))}
      />
    </div>
  );
}
