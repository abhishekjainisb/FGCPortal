import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canViewAdminArea, visibleAdminCampusIds, canEditBudgetFor } from "@/lib/permissions";
import { getBalancesForOrgs, getCampusPool } from "@/lib/budgetLedger";
import { PageHeader } from "@/components/ui";
import CampusBudgetPanel from "@/components/CampusBudgetPanel";

export default async function BudgetsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v || !canViewAdminArea(v)) redirect("/");

  const campusIds = visibleAdminCampusIds(v);
  const campuses = await prisma.campus.findMany({
    where: v.isSuperAdmin ? {} : { id: { in: campusIds } },
    orderBy: { name: "asc" },
  });

  const blocks = await Promise.all(
    campuses.map(async (c) => {
      const orgs = await prisma.organisation.findMany({
        where: { campusId: c.id },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      });
      const bal = await getBalancesForOrgs(orgs.map((o) => o.id));
      const pool = await getCampusPool(c.id);
      return {
        campusId: c.id,
        campusName: c.name,
        pool,
        canEdit: canEditBudgetFor(v, c.id),
        orgs: orgs.map((o) => ({ id: o.id, name: o.name, type: o.type, ...bal[o.id] })),
      };
    })
  );

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Budgets"
        subtitle="Each campus holds its own pool and allots from it independently. Nothing is shared across campuses."
      />
      <div className="space-y-8">
        {blocks.map((b) => (
          <CampusBudgetPanel key={b.campusId} {...b} />
        ))}
      </div>
    </div>
  );
}
