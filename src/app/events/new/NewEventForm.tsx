"use client";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Panel, Field, inputClass, Button, Notice, PillGroup, Badge } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { BUDGET_LINES } from "@/lib/categories";
import { useToast } from "@/components/Toast";

type Org = { id: string; name: string; campus: string; available: number; tierKey: string | null };
type PickableOrg = { id: string; name: string; campus: string };
type Band = { min: number; max: number | null; tiers: string[] };

type SpeakerClass = "INTERNAL_P2P" | "INTERNAL_FACULTY" | "EXTERNAL_INDUSTRY" | "EXTERNAL_ALUMNI";
type Mode = "IN_PERSON" | "ONLINE";
type Scope = "HYDERABAD" | "MOHALI" | "BOTH";

const isExternal = (s: SpeakerClass) => s === "EXTERNAL_INDUSTRY" || s === "EXTERNAL_ALUMNI";
const leadDays = (s: SpeakerClass, m: Mode) => (!isExternal(s) ? 5 : m === "ONLINE" ? 7 : 21);

type CoOwnerDraft = { orgId: string; sharePercentage: string };

type InitialValues = {
  sessionTitle: string;
  agenda: string;
  campusScope: Scope;
  mode: Mode;
  sessionAt: string;
  expectedStudents: string;
  registrationLink: string;
  draftInviteEmail: string;
  speakerName: string;
  speakerDesignation: string;
  speakerClass: SpeakerClass;
  speakerRequirements: string;
  budget: Record<string, string>;
  budgetAdditional: string;
  budgetAdditionalNote: string;
  isMultiClub?: boolean;
  coOwners?: CoOwnerDraft[];
};

export default function NewEventForm({
  orgs,
  allOrgs,
  bands,
  formMode = "create",
  eventId,
  initial,
}: {
  orgs: Org[];
  /** Every club (across both campuses) eligible to be picked as a co-owner — spec 5.5. */
  allOrgs: PickableOrg[];
  bands: Band[];
  formMode?: "create" | "edit";
  eventId?: string;
  initial?: InitialValues;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "");
  const [sessionTitle, setSessionTitle] = useState(initial?.sessionTitle ?? "");
  const [agenda, setAgenda] = useState(initial?.agenda ?? "");
  const [campusScope, setCampusScope] = useState<Scope>(initial?.campusScope ?? "HYDERABAD");
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "IN_PERSON");
  const [sessionAt, setSessionAt] = useState(initial?.sessionAt ?? "");
  const [expectedStudents, setExpectedStudents] = useState(initial?.expectedStudents ?? "");
  const [registrationLink, setRegistrationLink] = useState(initial?.registrationLink ?? "");
  const [draftInviteEmail, setDraftInviteEmail] = useState(initial?.draftInviteEmail ?? "");

  const [speakerName, setSpeakerName] = useState(initial?.speakerName ?? "");
  const [speakerDesignation, setSpeakerDesignation] = useState(initial?.speakerDesignation ?? "");
  const [speakerClass, setSpeakerClass] = useState<SpeakerClass>(initial?.speakerClass ?? "INTERNAL_P2P");
  const [speakerRequirements, setSpeakerRequirements] = useState(initial?.speakerRequirements ?? "");

  const [budget, setBudget] = useState<Record<string, string>>(initial?.budget ?? {});
  const [budgetAdditional, setBudgetAdditional] = useState(initial?.budgetAdditional ?? "");
  const [budgetAdditionalNote, setBudgetAdditionalNote] = useState(initial?.budgetAdditionalNote ?? "");

  const [isMultiClub, setIsMultiClub] = useState(initial?.isMultiClub ?? false);
  const [coOwners, setCoOwners] = useState<CoOwnerDraft[]>(initial?.coOwners ?? []);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const org = orgs.find((o) => o.id === orgId);
  const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

  const coOwnerShareSum = coOwners.reduce((s, c) => s + num(c.sharePercentage), 0);
  const leadShare = Math.max(0, 100 - coOwnerShareSum);
  const coOwnersValid =
    !isMultiClub ||
    (coOwners.length > 0 &&
      coOwners.every((c) => c.orgId && num(c.sharePercentage) > 0 && num(c.sharePercentage) <= 100) &&
      new Set(coOwners.map((c) => c.orgId)).size === coOwners.length &&
      coOwnerShareSum <= 100.01);

  const pickableCoOwners = allOrgs.filter((o) => o.id !== orgId && !coOwners.some((c) => c.orgId === o.id));

  const total = useMemo(
    () => BUDGET_LINES.reduce((s, l) => s + num(budget[l.key] ?? ""), 0) + num(budgetAdditional),
    [budget, budgetAdditional]
  );

  const required = leadDays(speakerClass, mode);
  const daysOut = sessionAt ? Math.floor((new Date(sessionAt).getTime() - Date.now()) / 86400000) : null;
  const leadTimeShort = daysOut !== null && daysOut < required;

  // Preview only — the server independently re-derives the real chain.
  const band = total > 0 ? bands.find((b) => total >= b.min && (b.max === null || total <= b.max)) : null;
  const chain = band ? band.tiers.filter((t) => !(org?.tierKey && org.tierKey === t)) : [];
  const skipped = band && org?.tierKey ? band.tiers.filter((t) => t === org.tierKey) : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coOwnersValid) {
      setError("Fix the co-owner split before submitting — see the notes under Co-owners.");
      return;
    }
    setBusy(true);
    setError(null);
    const body = {
      leadOrgId: orgId,
      sessionTitle,
      agenda,
      campusScope,
      mode,
      sessionAt,
      expectedStudents,
      registrationLink,
      draftInviteEmail,
      speakerName,
      speakerDesignation,
      speakerClass,
      speakerRequirements,
      budgetAirfare: num(budget.budgetAirfare ?? ""),
      budgetAccommodation: num(budget.budgetAccommodation ?? ""),
      budgetGifts: num(budget.budgetGifts ?? ""),
      budgetFnb: num(budget.budgetFnb ?? ""),
      budgetAv: num(budget.budgetAv ?? ""),
      budgetAdditional: num(budgetAdditional),
      budgetAdditionalNote,
      isMultiClub,
      coOwners: isMultiClub ? coOwners.map((c) => ({ orgId: c.orgId, sharePercentage: num(c.sharePercentage) })) : [],
    };
    const res = await fetch(formMode === "edit" ? `/api/events/${eventId}` : "/api/events", {
      method: formMode === "edit" ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    const awaitingCoOwners = Boolean(data.awaitingCoOwners);
    showToast(
      awaitingCoOwners
        ? "Submitted — waiting on co-owner sign-off before it enters the approval chain."
        : formMode === "edit"
          ? "Event updated and resubmitted for approval."
          : "Event submitted for approval.",
      "good"
    );
    router.push(`/events/${formMode === "edit" ? eventId : data.id}`);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Notice tone="accent">
        Approval lead times: Internal — 5 days. External online — 1 week. External in-person — 3 weeks.
        Submissions inside the window are returned for resubmission with the date flagged.
      </Notice>

      {error && <Notice tone="bad" title="Couldn&apos;t submit">{error}</Notice>}

      <Panel title="Session details">
        <div className="space-y-5">
          <Field label="Raised by">
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={inputClass} disabled={formMode === "edit"}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} — {o.campus} ({fmtINR(o.available)} available)
                </option>
              ))}
            </select>
          </Field>

          <Field label="Session title">
            <input
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              required
              className={inputClass}
              placeholder="e.g. AI in Finance: A practitioner's view"
            />
          </Field>

          <Field label="Agenda / session description">
            <textarea
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              required
              rows={4}
              className={inputClass}
              placeholder="Brief description of topics, format and objectives…"
            />
          </Field>

          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <span className="mb-1.5 block text-sm text-ink-700">Campus</span>
              <PillGroup
                value={campusScope}
                onChange={setCampusScope}
                options={[
                  { value: "HYDERABAD", label: "Hyderabad" },
                  { value: "MOHALI", label: "Mohali" },
                  { value: "BOTH", label: "Both" },
                ]}
              />
              {campusScope === "BOTH" && (
                <p className="mt-1.5 text-xs text-ink-400">
                  Audience only. Funding still comes wholly from {org?.campus ?? "the raising club"}&apos;s pool.
                </p>
              )}
            </div>
            <div>
              <span className="mb-1.5 block text-sm text-ink-700">Mode</span>
              <PillGroup
                value={mode}
                onChange={setMode}
                options={[
                  { value: "IN_PERSON", label: "In-person" },
                  { value: "ONLINE", label: "Online" },
                ]}
              />
            </div>
            <Field label="Date & time" hint={daysOut !== null ? `${daysOut} days out · ${required} required` : undefined}>
              <input type="datetime-local" value={sessionAt} onChange={(e) => setSessionAt(e.target.value)} className={inputClass} />
            </Field>
          </div>

          {leadTimeShort && (
            <Notice tone="warn" title="Inside the lead-time window">
              This needs {required} days&apos; notice and has {daysOut}. You can still submit — it&apos;ll come straight
              back for a date change.
            </Notice>
          )}

          <div className="grid gap-5 md:grid-cols-3">
            <Field label="Expected no. of students">
              <input type="number" min={0} value={expectedStudents} onChange={(e) => setExpectedStudents(e.target.value)} className={inputClass} placeholder="e.g. 80" />
            </Field>
            <Field label="Registration link">
              <input value={registrationLink} onChange={(e) => setRegistrationLink(e.target.value)} className={inputClass} placeholder="https://forms… or leave blank" />
            </Field>
            <Field label="Draft invitation email to speaker">
              <input value={draftInviteEmail} onChange={(e) => setDraftInviteEmail(e.target.value)} className={inputClass} placeholder="Paste or compose…" />
            </Field>
          </div>
        </div>
      </Panel>

      <Panel title="Multi-club (optional)">
        <div className="space-y-4">
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={isMultiClub}
              onChange={(e) => {
                setIsMultiClub(e.target.checked);
                if (!e.target.checked) setCoOwners([]);
              }}
              className="h-4 w-4 rounded border-line"
            />
            <span className="font-medium text-ink-900">This session is co-hosted with one or more other clubs</span>
          </label>

          {isMultiClub && (
            <div className="space-y-3 border-t border-line-soft pt-4">
              <p className="text-sm text-ink-500">
                {org?.name ?? "The raising club"} is the lead — it owns the post-event report. Each co-owner commits a
                % of the total expense and must accept before this goes to FGC.
              </p>

              {coOwners.map((c, i) => (
                <div key={i} className="flex items-end gap-3">
                  <div className="flex-1">
                    <Field label={i === 0 ? "Co-owner organisation" : ""}>
                      <select
                        value={c.orgId}
                        onChange={(e) => {
                          const next = [...coOwners];
                          next[i] = { ...next[i], orgId: e.target.value };
                          setCoOwners(next);
                        }}
                        className={inputClass}
                      >
                        <option value="">Select…</option>
                        {[...pickableCoOwners, ...(c.orgId ? allOrgs.filter((o) => o.id === c.orgId) : [])].map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} — {o.campus}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="w-36">
                    <Field label={i === 0 ? "Share (%)" : ""}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={c.sharePercentage}
                        onChange={(e) => {
                          const next = [...coOwners];
                          next[i] = { ...next[i], sharePercentage: e.target.value };
                          setCoOwners(next);
                        }}
                        className={inputClass}
                        placeholder="e.g. 40"
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCoOwners(coOwners.filter((_, j) => j !== i))}
                    className="mb-0.5 rounded-md border border-line px-3 py-2.5 text-sm font-semibold text-bad-700 hover:border-bad-300"
                  >
                    Remove
                  </button>
                </div>
              ))}

              {pickableCoOwners.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCoOwners([...coOwners, { orgId: "", sharePercentage: "" }])}
                  className="rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink-700 hover:border-ink-400"
                >
                  + Add co-owner
                </button>
              )}

              <div className="flex items-center justify-between rounded-md bg-paper px-4 py-3 text-sm">
                <span>
                  {org?.name ?? "Lead"} (lead) — implied share: <strong>{leadShare.toFixed(1)}%</strong>
                </span>
                <span className={coOwnerShareSum > 100.01 ? "font-semibold text-bad-700" : "text-ink-500"}>
                  Co-owners total: {coOwnerShareSum.toFixed(1)}%
                </span>
              </div>

              {!coOwnersValid && (
                <Notice tone="warn">
                  Add at least one co-owner, each with a share between 0 and 100%, no duplicates, and shares that don&apos;t
                  add up to more than 100%.
                </Notice>
              )}
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Speaker details">
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Speaker name">
              <input value={speakerName} onChange={(e) => setSpeakerName(e.target.value)} className={inputClass} placeholder="Full name" />
            </Field>
            <Field label="Designation">
              <input value={speakerDesignation} onChange={(e) => setSpeakerDesignation(e.target.value)} className={inputClass} placeholder="Title / role" />
            </Field>
          </div>

          <div>
            <span className="mb-1.5 block text-sm text-ink-700">Speaker classification</span>
            <PillGroup
              value={speakerClass}
              onChange={setSpeakerClass}
              options={[
                { value: "INTERNAL_P2P", label: "Internal — P2P" },
                { value: "INTERNAL_FACULTY", label: "Internal — Faculty" },
                { value: "EXTERNAL_INDUSTRY", label: "External — Industry expert" },
                { value: "EXTERNAL_ALUMNI", label: "External — Alumni" },
              ]}
            />
          </div>

          {isExternal(speakerClass) && mode === "IN_PERSON" && (
            <Notice tone="warn">External in-person speaker requirements must be submitted at least 3 weeks in advance.</Notice>
          )}

          <Field label="Speaker requirements (external in-person)">
            <textarea
              value={speakerRequirements}
              onChange={(e) => setSpeakerRequirements(e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="Travel, accommodation, AV, dietary needs…"
            />
          </Field>
        </div>
      </Panel>

      <Panel title="Budget estimates">
        <div className="space-y-4">
          {BUDGET_LINES.map((l) => (
            <div key={l.key} className="flex items-end gap-4">
              <div className="flex-1">
                <Field label={l.label}>
                  <input
                    type="number"
                    min={0}
                    value={budget[l.key] ?? ""}
                    onChange={(e) => setBudget((b) => ({ ...b, [l.key]: e.target.value }))}
                    className={inputClass}
                    placeholder="₹ 0"
                  />
                </Field>
              </div>
              <div className="w-32 pb-3 text-sm text-ink-400">{l.hint}</div>
            </div>
          ))}

          <Field label="Additional expenses — description & comments">
            <textarea
              value={budgetAdditionalNote}
              onChange={(e) => setBudgetAdditionalNote(e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="Describe any expenses not covered above (e.g. printing, décor, miscellaneous logistics)…"
            />
          </Field>

          <div className="max-w-sm">
            <Field label="Additional expenses amount (₹)">
              <input type="number" min={0} value={budgetAdditional} onChange={(e) => setBudgetAdditional(e.target.value)} className={inputClass} placeholder="₹ 0" />
            </Field>
          </div>

          <div className="flex items-center justify-between rounded-md bg-paper px-4 py-3.5">
            <span className="font-bold text-ink-900">Estimated total</span>
            <span className="tabular text-lg font-bold text-navy-800">{fmtINR(total)}</span>
          </div>

          {org && total > org.available && (
            <Notice tone="warn">
              This exceeds {org.name}&apos;s available budget of {fmtINR(org.available)}. You can still submit — approvers
              will see the shortfall.
            </Notice>
          )}
        </div>
      </Panel>

      <Panel title="Approval chain (auto-routed by amount)">
        {total <= 0 ? (
          <p className="text-sm text-ink-400">Enter budget estimates to see who needs to approve this.</p>
        ) : chain.length === 0 ? (
          <p className="text-sm text-ink-700">
            Nobody — {org?.name} is the only approver at this amount, so it&apos;s approved on submission.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {chain.map((t, i) => (
              <span key={t} className="flex items-center gap-2">
                {i > 0 && <span className="text-ink-400">→</span>}
                <span className="rounded-md border border-line bg-[#fafafb] px-4 py-2.5">
                  <span className="block text-sm font-semibold text-ink-900">{t}</span>
                  <span className="block text-xs text-ink-400">Step {i + 1}</span>
                </span>
              </span>
            ))}
            <span className="flex items-center gap-2">
              <span className="text-ink-400">→</span>
              <span className="rounded-md border border-good-200 bg-good-50 px-4 py-2.5">
                <span className="block text-sm font-semibold text-good-700">Approved</span>
                <span className="block text-xs text-good-700/70">Budget reserved</span>
              </span>
            </span>
          </div>
        )}
        {skipped.length > 0 && (
          <p className="mt-3 text-xs text-ink-500">
            {skipped.join(", ")} is skipped — an organisation never approves its own request.
          </p>
        )}
      </Panel>

      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy || !coOwnersValid}>
          {busy
            ? "Submitting…"
            : formMode === "edit"
              ? "Update & resubmit"
              : isMultiClub
                ? "Send to co-owners for sign-off"
                : "Submit for approval"}
        </Button>
      </div>
    </form>
  );
}
