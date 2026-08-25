"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Badge, CampusChip } from "@/components/ui";

type UserOption = {
  id: string;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  memberships: { org: string; campus: string; position: string; isApprovalBody: boolean }[];
};

export default function LoginPicker({ users }: { users: UserOption[] }) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);

  const pick = async (userId: string) => {
    setLoading(userId);
    await fetch("/api/dev-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    router.push("/");
    router.refresh();
  };

  const byCampus = (campus: string) =>
    users.filter((u) => !u.isSuperAdmin && u.memberships.some((m) => m.campus === campus));
  const admins = users.filter((u) => u.isSuperAdmin);

  const renderUser = (u: UserOption) => (
    <button
      key={u.id}
      onClick={() => pick(u.id)}
      disabled={loading !== null}
      className="w-full text-left transition hover:-translate-y-px disabled:opacity-50"
    >
      <Card className="h-full p-4 hover:border-brand-600">
        <div className="font-semibold text-ink-900">{u.name}</div>
        <div className="mt-0.5 text-sm text-ink-400">{u.email}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {u.isSuperAdmin && <Badge tone="accent">Super Admin</Badge>}
          {u.memberships.map((m, i) => (
            <span key={i} className="flex items-center gap-2">
              <Badge tone={m.isApprovalBody ? "accent" : "neutral"}>
                {m.position.toLowerCase()} · {m.org}
              </Badge>
              <CampusChip name={m.campus} />
            </span>
          ))}
        </div>
      </Card>
    </button>
  );

  return (
    <div className="space-y-8">
      {["Hyderabad", "Mohali"].map((campus) => (
        <section key={campus}>
          <div className="mb-3 flex items-center gap-3">
            <CampusChip name={campus} />
            <span className="text-xs text-ink-400">
              separate budget, separate FGC, separate ASA &amp; CAPD
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">{byCampus(campus).map(renderUser)}</div>
        </section>
      ))}
      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
          Cross-campus
        </div>
        <div className="grid gap-3 sm:grid-cols-2">{admins.map(renderUser)}</div>
      </section>
    </div>
  );
}
