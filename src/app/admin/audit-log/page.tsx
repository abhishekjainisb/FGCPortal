import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canViewAdminArea, canManageUsersAnywhere } from "@/lib/permissions";
import { PageHeader, Panel, Badge, EmptyState } from "@/components/ui";

const ENTITY_LABEL: Record<string, string> = {
  Event: "Event",
  ReimbursementRequest: "Reimbursement",
  Organisation: "Organisation / budget",
  User: "User",
  OrgMembership: "Membership",
  ApprovalChainConfig: "Approval config",
};

const LIMIT = 200;

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ entity?: string }> }) {
  const { entity } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v || (!canViewAdminArea(v) && !canManageUsersAnywhere(v))) redirect("/");

  const entries = await prisma.auditLogEntry.findMany({
    where: entity ? { entityType: entity } : {},
    include: { actor: true },
    orderBy: { timestamp: "desc" },
    take: LIMIT,
  });

  const entityTypes = await prisma.auditLogEntry.findMany({
    distinct: ["entityType"],
    select: { entityType: true },
    orderBy: { entityType: "asc" },
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="Audit log"
        subtitle={`Every submission, approval decision, budget edit, and user-management action, most recent first. Showing up to the last ${LIMIT} — the Excel export includes the full history.`}
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <a
          href="/admin/audit-log"
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${!entity ? "border-navy-800 bg-navy-800 text-white" : "border-line text-ink-700 hover:border-ink-400"}`}
        >
          All
        </a>
        {entityTypes.map((t) => (
          <a
            key={t.entityType}
            href={`/admin/audit-log?entity=${encodeURIComponent(t.entityType)}`}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${entity === t.entityType ? "border-navy-800 bg-navy-800 text-white" : "border-line text-ink-700 hover:border-ink-400"}`}
          >
            {ENTITY_LABEL[t.entityType] ?? t.entityType}
          </a>
        ))}
      </div>

      <Panel>
        {entries.length === 0 ? (
          <EmptyState>No audit entries yet.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-ink-400">
                <tr>
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Entity</th>
                  <th className="px-3 py-2">By</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((a) => (
                  <tr key={a.id} className="border-t border-line-soft">
                    <td className="tabular px-3 py-2 whitespace-nowrap text-ink-500">
                      {a.timestamp.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="px-3 py-2 font-semibold text-ink-900">{a.action.replaceAll("_", " ")}</td>
                    <td className="px-3 py-2">
                      <Badge>{ENTITY_LABEL[a.entityType] ?? a.entityType}</Badge>
                    </td>
                    <td className="px-3 py-2 text-ink-700">{a.actor?.name ?? "system"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
