import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canManageUsersAnywhere, manageableCampusIds } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import UsersManager from "@/components/UsersManager";

export default async function UsersAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v || !canManageUsersAnywhere(v)) redirect("/");

  const campusIds = manageableCampusIds(v);
  const orgs = await prisma.organisation.findMany({
    where: v.isSuperAdmin ? {} : { campusId: { in: campusIds } },
    include: { campus: true },
    orderBy: [{ campus: { name: "asc" } }, { type: "asc" }, { name: "asc" }],
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="Users"
        subtitle={
          v.isSuperAdmin
            ? "Register ISB emails, place them into a student body or admin body, and enable/disable accounts across both campuses."
            : `Register ISB emails and manage memberships for organisations on your campus (${orgs
                .map((o) => o.campus.name)
                .filter((n, i, a) => a.indexOf(n) === i)
                .join(", ")}).`
        }
      />
      <UsersManager
        isSuperAdmin={v.isSuperAdmin}
        organisations={orgs.map((o) => ({
          id: o.id,
          name: o.name,
          type: o.type,
          campusId: o.campusId,
          campusName: o.campus.name,
          isApprovalBody: o.approvalTierKey !== null,
        }))}
      />
    </div>
  );
}
