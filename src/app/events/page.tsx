import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, memberOrgIds, submittableOrgIds, visibleAdminCampusIds, canViewAdminArea } from "@/lib/permissions";
import { Card, PageHeader, LinkButton, EmptyState } from "@/components/ui";
import EventsTable from "@/components/EventsTable";

export default async function EventsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const adminCampusIds = visibleAdminCampusIds(v);
  const myOrgIds = memberOrgIds(v);

  // Admins see their campus's events; everyone else sees events they lead
  // OR are invited into as a co-owner (Phase 2, spec 5.5) — an invite you
  // haven't even responded to yet still needs to show up somewhere.
  const myOrgCondition = { OR: [{ leadOrgId: { in: myOrgIds } }, { coOwners: { some: { orgId: { in: myOrgIds } } } }] };
  const where = v.isSuperAdmin
    ? {}
    : canViewAdminArea(v)
      ? { OR: [{ campusId: { in: adminCampusIds } }, myOrgCondition] }
      : myOrgCondition;

  const events = await prisma.event.findMany({
    where,
    include: {
      leadOrg: true,
      campus: true,
      createdBy: true,
      approvalSteps: { orderBy: { stepOrder: "asc" }, include: { approverOrg: true } },
      coOwners: { include: { org: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <PageHeader
        title="Events"
        subtitle="Every session you can see, and where each sits in its approval chain."
        action={submittableOrgIds(v).length > 0 ? <LinkButton href="/events/new">New session</LinkButton> : undefined}
      />
      <Card>
        {events.length === 0 ? (
          <EmptyState>No events yet. Raise one to get started.</EmptyState>
        ) : (
          <EventsTable
            events={events.map((e) => ({
              id: e.id,
              sessionTitle: e.sessionTitle,
              agenda: e.agenda,
              status: e.status,
              estimatedTotalExpense: e.estimatedTotalExpense,
              leadOrgName: e.leadOrg.name,
              campusName: e.campus.name,
              createdByName: e.createdBy.name,
              isMultiClub: e.isMultiClub,
              coOwners: e.coOwners.map((c) => ({
                orgName: c.org.name,
                sharePercentage: c.sharePercentage,
                acceptanceStatus: c.acceptanceStatus,
              })),
              campusScope: e.campusScope,
              mode: e.mode,
              sessionAt: e.sessionAt ? e.sessionAt.toISOString() : null,
              expectedStudents: e.expectedStudents,
              registrationLink: e.registrationLink,
              speakerName: e.speakerName,
              speakerDesignation: e.speakerDesignation,
              speakerClass: e.speakerClass,
              speakerRequirements: e.speakerRequirements,
              budgetAirfare: e.budgetAirfare,
              budgetAccommodation: e.budgetAccommodation,
              budgetGifts: e.budgetGifts,
              budgetFnb: e.budgetFnb,
              budgetAv: e.budgetAv,
              budgetAdditional: e.budgetAdditional,
              budgetAdditionalNote: e.budgetAdditionalNote,
              approvalSteps: e.approvalSteps.map((s) => ({
                approverOrgName: s.approverOrg.name,
                status: s.status,
                actorName: null,
                comment: s.comment,
              })),
            }))}
          />
        )}
      </Card>
    </div>
  );
}
