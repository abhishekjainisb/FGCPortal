import type { Metadata } from "next";
import "./globals.css";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canViewAdminArea, canManageUsersAnywhere } from "@/lib/permissions";
import { getPendingCounts } from "@/lib/pendingCounts";
import NavBar from "@/components/NavBar";
import { ToastProvider } from "@/components/Toast";

export const metadata: Metadata = {
  title: "ISB Student Bodies Portal",
  description: "Events, budgets and reimbursements for ISB student bodies",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  let nav = null;

  if (user) {
    const v = await getViewer(user.id);
    if (v) {
      const m = v.memberships[0];
      const contextLine = v.isSuperAdmin
        ? "Super Admin — all campuses"
        : m
          ? `${m.orgName} — ${m.campusName}`
          : "No active membership";
      const counts = await getPendingCounts(v);

      nav = (
        <NavBar
          userName={v.name}
          contextLine={contextLine}
          tabs={[
            { href: "/", label: "Overview" },
            { href: "/events", label: "Events approval", count: counts.events },
            { href: "/reimbursements", label: "Reimbursement", count: counts.reimbursements },
            ...(canViewAdminArea(v)
              ? [
                  { href: "/reports", label: "Reports" },
                  { href: "/admin/budgets", label: "Budgets" },
                  { href: "/admin/approval-config", label: "Settings" },
                ]
              : []),
            ...(canManageUsersAnywhere(v) ? [{ href: "/admin/users", label: "Users" }] : []),
            ...(canViewAdminArea(v) || canManageUsersAnywhere(v)
              ? [{ href: "/admin/audit-log", label: "Audit log" }]
              : []),
          ]}
        />
      );
    }
  }

  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col">
        <ToastProvider>
          {nav}
          <main className="flex-1">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
