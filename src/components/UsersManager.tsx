"use client";
import { useEffect, useState, useCallback } from "react";
import { Panel, Badge, Button, Field, Notice, inputClass, EmptyState, CampusChip } from "@/components/ui";
import { allowedPositionsForOrg } from "@/lib/orgPositions";
import { useToast } from "@/components/Toast";

type Org = {
  id: string;
  name: string;
  type: string;
  campusId: string;
  campusName: string;
  isApprovalBody: boolean;
};

type Membership = {
  id: string;
  orgId: string;
  orgName: string;
  campusName: string;
  campusId: string;
  position: string;
  startDate: string;
  endDate: string | null;
  isApprovalBody: boolean;
};

type UserRow = {
  id: string;
  email: string;
  name: string;
  active: boolean;
  isSuperAdmin: boolean;
  memberships: Membership[];
};

const POSITION_LABEL: Record<string, string> = {
  VOLUNTEER: "Volunteer",
  MEMBER: "Member",
  LC: "LC",
  VP: "VP",
  PRESIDENT: "President",
  DIRECTOR: "Director",
};

export default function UsersManager({
  isSuperAdmin,
  organisations,
}: {
  isSuperAdmin: boolean;
  organisations: Org[];
}) {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/users");
    const data = await res.json();
    if (res.ok) setUsers(data.users);
    else setError(data.error || "Failed to load users.");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-8">
      {error && <Notice tone="bad">{error}</Notice>}
      <CreateUserPanel onCreated={load} />
      <ImportPanel onImported={load} />
      <Panel title="All users">
        {users === null ? (
          <div className="py-8 text-center text-ink-400">Loading…</div>
        ) : users.length === 0 ? (
          <EmptyState>No users yet.</EmptyState>
        ) : (
          <div className="space-y-3">
            {users.map((u) => (
              <UserRowCard key={u.id} user={u} organisations={organisations} isSuperAdmin={isSuperAdmin} onChanged={load} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function CreateUserPanel({ onCreated }: { onCreated: () => void }) {
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOk(false);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create user.");
        return;
      }
      setEmail("");
      setName("");
      setOk(true);
      showToast(`${name} was registered.`, "good");
      onCreated();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Panel title="Register a new user">
      <p className="mb-4 -mt-2 text-sm text-ink-500">
        Adds an ISB email to the system so it can sign in with an emailed code. Assign them to a
        student body or admin body afterwards from the list below.
      </p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="ISB email">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@isb.edu"
            className={inputClass}
          />
        </Field>
        <Field label="Full name">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jane Student"
            className={inputClass}
          />
        </Field>
        <Button type="submit" disabled={loading}>
          {loading ? "Adding…" : "Add user"}
        </Button>
      </form>
      {error && (
        <div className="mt-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      {ok && !error && (
        <div className="mt-3">
          <Notice tone="good">User registered. Assign them to an organisation below.</Notice>
        </div>
      )}
    </Panel>
  );
}

function ImportPanel({ onImported }: { onImported: () => void }) {
  const { showToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ created: number; updated: number; skipped: number } | null>(null);
  const [skippedRows, setSkippedRows] = useState<{ row: number; email: string; reason: string }[]>([]);

  const submit = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setSummary(null);
    setSkippedRows([]);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/users/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Import failed.");
        return;
      }
      setSummary(data.summary);
      setSkippedRows(
        data.rows.filter((r: { status: string }) => r.status === "skipped")
      );
      showToast(
        `Import complete: ${data.summary.created} created, ${data.summary.updated} updated, ${data.summary.skipped} skipped.`,
        data.summary.skipped > 0 ? "accent" : "good"
      );
      onImported();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Panel title="One-time bulk import">
      <p className="mb-4 -mt-2 text-sm text-ink-500">
        Upload a spreadsheet of everyone&apos;s existing rosters instead of adding people one by
        one. Safe to re-run — matching rows are skipped, not duplicated.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/admin/users/template" className="text-sm font-semibold text-accent-700 underline hover:text-navy-800">
          Download template
        </a>
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm text-ink-700"
        />
        <Button variant="secondary" disabled={!file || loading} onClick={submit}>
          {loading ? "Importing…" : "Import"}
        </Button>
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      {summary && (
        <div className="mt-3 space-y-2">
          <Notice tone="good">
            {summary.created} created, {summary.updated} updated, {summary.skipped} skipped.
          </Notice>
          {skippedRows.length > 0 && (
            <div className="max-h-56 overflow-auto rounded-md border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper text-ink-500">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {skippedRows.map((r, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-2 tabular">{r.row}</td>
                      <td className="px-3 py-2">{r.email}</td>
                      <td className="px-3 py-2 text-ink-500">{r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function UserRowCard({
  user,
  organisations,
  isSuperAdmin,
  onChanged,
}: {
  user: UserRow;
  organisations: Org[];
  isSuperAdmin: boolean;
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [orgId, setOrgId] = useState(organisations[0]?.id ?? "");
  const selectedOrg = organisations.find((o) => o.id === orgId);
  const allowedPositions = selectedOrg
    ? allowedPositionsForOrg({ type: selectedOrg.type, isApprovalBody: selectedOrg.isApprovalBody })
    : [];
  const [position, setPosition] = useState<string>(allowedPositions[0] ?? "LC");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onOrgChange = (id: string) => {
    setOrgId(id);
    const org = organisations.find((o) => o.id === id);
    const allowed = org ? allowedPositionsForOrg({ type: org.type, isApprovalBody: org.isApprovalBody }) : [];
    if (allowed.length && !allowed.includes(position as (typeof allowed)[number])) setPosition(allowed[0]);
  };

  const toggleActive = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !user.active }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update user.");
        return;
      }
      showToast(`${user.name} was ${user.active ? "disabled" : "enabled"}.`, "good");
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const addMembership = async () => {
    if (!orgId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/memberships`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId, position }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add membership.");
        return;
      }
      showToast(`${user.name} added to ${selectedOrg?.name ?? "organisation"} as ${POSITION_LABEL[position] ?? position}.`, "good");
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const endMembership = async (membershipId: string, label: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/memberships/${membershipId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "end" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to end membership.");
        return;
      }
      showToast(`Ended ${label} for ${user.name}.`, "good");
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const activeMemberships = user.memberships.filter((m) => !m.endDate);
  const pastMemberships = user.memberships.filter((m) => m.endDate);

  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-ink-900">{user.name}</span>
            {user.isSuperAdmin && <Badge tone="accent">Super Admin</Badge>}
            <Badge tone={user.active ? "good" : "bad"}>{user.active ? "Active" : "Disabled"}</Badge>
          </div>
          <div className="text-sm text-ink-400">{user.email}</div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Close" : "Manage"}
          </Button>
          {(!user.isSuperAdmin || isSuperAdmin) && (
            <Button variant={user.active ? "warn" : "good"} disabled={busy} onClick={toggleActive}>
              {user.active ? "Disable" : "Enable"}
            </Button>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {activeMemberships.length === 0 && <span className="text-xs text-ink-400">No current organisation membership.</span>}
        {activeMemberships.map((m) => (
          <span key={m.id} className="flex items-center gap-1.5">
            <Badge tone={m.isApprovalBody ? "accent" : "neutral"}>
              {m.position.toLowerCase()} · {m.orgName}
            </Badge>
            <CampusChip name={m.campusName} />
          </span>
        ))}
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          {organisations.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <Field label="Add to organisation">
                <select value={orgId} onChange={(e) => onOrgChange(e.target.value)} className={inputClass}>
                  {organisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.campusName})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Position">
                <select value={position} onChange={(e) => setPosition(e.target.value)} className={inputClass}>
                  {allowedPositions.map((p) => (
                    <option key={p} value={p}>
                      {POSITION_LABEL[p] ?? p}
                    </option>
                  ))}
                </select>
              </Field>
              <Button variant="secondary" disabled={busy} onClick={addMembership}>
                Add
              </Button>
            </div>
          ) : (
            <div className="text-sm text-ink-400">No organisations available to assign on your campus.</div>
          )}

          {activeMemberships.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
                End a membership (turnover / offboarding)
              </div>
              <div className="space-y-2">
                {activeMemberships.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-md bg-paper px-3 py-2 text-sm">
                    <span>
                      {m.position.toLowerCase()} · {m.orgName} ({m.campusName})
                    </span>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => endMembership(m.id, `${m.position.toLowerCase()} · ${m.orgName}`)}
                    >
                      End
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pastMemberships.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">Past</div>
              <div className="flex flex-wrap gap-2">
                {pastMemberships.map((m) => (
                  <Badge key={m.id} tone="neutral">
                    {m.position.toLowerCase()} · {m.orgName} (ended)
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
    </div>
  );
}
