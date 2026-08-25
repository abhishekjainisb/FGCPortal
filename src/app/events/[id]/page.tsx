import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getViewer, canApproveForOrg, canSubmitFor, isFgcFor } from "@/lib/permissions";
import { currentPendingStep } from "@/lib/approvalChain";
import { getEventClaimPosition, getEventReservation, getOrgBalances } from "@/lib/budgetLedger";
import { getSlaSetting, daysPendingAtCurrentStep } from "@/lib/sla";
import { fmtINR } from "@/lib/format";
import { checkLeadTime, leadTimeLabel } from "@/lib/leadTime";
import { Panel, PageHeader, Badge, Notice, LinkButton, CampusChip } from "@/components/ui";
import { eventTone, eventLabel } from "@/lib/status";
import ApprovalChainView from "@/components/ApprovalChainView";
import ApprovalStepActions from "@/components/ApprovalStepActions";
import CloseEventButton from "@/components/CloseEventButton";
import CoOwnersPanel from "@/components/CoOwnersPanel";
import EventReportPanel from "@/components/EventReportPanel";
import { BUDGET_LINES } from "@/lib/categories";
import { getEventParticipants } from "@/lib/eventParticipants";
import { canViewAdminArea } from "@/lib/permissions";

const SPEAKER_LABEL: Record<string, string> = {
  INTERNAL_P2P: "Internal — P2P",
  INTERNAL_FACULTY: "Internal — Faculty",
  EXTERNAL_INDUSTRY: "External — Industry expert",
  EXTERNAL_ALUMNI: "External — Alumni",
};

export default async function EventDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const v = await getViewer(user.id);
  if (!v) redirect("/login");

  const e = await prisma.event.findUnique({
    where: { id },
    include: {
      leadOrg: true,
      campus: true,
      createdBy: true,
      approvalSteps: { orderBy: { stepOrder: "asc" }, include: { actor: true, approverOrg: true } },
      reimbursementRequests: { include: { org: true } },
      coOwners: { include: { org: true } },
      report: true,
      attachments: { include: { uploadedBy: true }, orderBy: { uploadedAt: "asc" } },
    },
  });
  if (!e) notFound();

  const participants = await getEventParticipants(e.id);
  const myParticipantOrgIds = participants.filter((p) => canSubmitFor(v, p.orgId)).map((p) => p.orgId);
  const isParticipantOrAdmin =
    v.isSuperAdmin ||
    canViewAdminArea(v) ||
    participants.some((p) => v.memberships.some((m) => m.orgId === p.orgId)) ||
    myParticipantOrgIds.length > 0;

  const pending = currentPendingStep(e.approvalSteps);
  const canAct = pending && e.status === "PENDING_APPROVAL" && canApproveForOrg(v, pending.approverOrgId);
  const canEdit = e.status === "RETURNED_FOR_REVISION" && canSubmitFor(v, e.leadOrgId);
  const canClaim = e.status === "APPROVED" && myParticipantOrgIds.length > 0;
  const canClose = e.status === "APPROVED" && isFgcFor(v, e.campusId);
  // Post-event reporting is the LEAD club's obligation (spec 5.5 rule #7:
  // "one club must be designated lead — owns the memo"), not any co-owner's.
  const canEditReport = (e.status === "APPROVED" || e.status === "CLOSED") && canSubmitFor(v, e.leadOrgId);

  const pos = await getEventClaimPosition(e.id);
  const reserved = await getEventReservation(e.id);
  const orgBalance = await getOrgBalances(e.leadOrgId);
  const participantBalances = e.isMultiClub
    ? await Promise.all(
        participants.map(async (p) => ({
          ...p,
          org: await prisma.organisation.findUnique({ where: { id: p.orgId } }),
          balance: await getOrgBalances(p.orgId),
          claimPos: await getEventClaimPosition(e.id, p.orgId),
        }))
      )
    : [];
  const lead = checkLeadTime({ sessionAt: e.sessionAt, speakerClass: e.speakerClass, mode: e.mode });
  const slaThresholdDays = await getSlaSetting("EVENT");
  const daysPending = e.status === "PENDING_APPROVAL" ? daysPendingAtCurrentStep(e.approvalSteps, e.createdAt) : null;
  const isOverdue = daysPending !== null && daysPending >= slaThresholdDays;

  const lines = [
    ...BUDGET_LINES.map((l) => ({ label: l.label, value: (e as unknown as Record<string, number>)[l.key] })),
    { label: "Additional expenses", value: e.budgetAdditional },
  ].filter((l) => l.value > 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-6 py-8">
      <Link href="/events" className="text-sm font-semibold text-accent-700 hover:underline">
        ← All events
      </Link>

      <PageHeader
        title={e.sessionTitle}
        subtitle={`${e.leadOrg.name} · raised by ${e.createdBy.name}`}
        action={<Badge tone={eventTone[e.status]}>{eventLabel[e.status]}</Badge>}
      />

      {e.status === "RETURNED_FOR_REVISION" && !lead.ok && (
        <Notice tone="bad" title="This submission was returned for revision">
          {lead.reason}
        </Notice>
      )}

      {e.status === "PENDING_COOWNER_ACCEPTANCE" && (
        <Notice tone="accent" title="Waiting on co-owner sign-off">
          This is a multi-club session. It won&apos;t enter the approval chain until every co-owner below has accepted
          its committed share.
        </Notice>
      )}

      {pos.isOverrun && (
        <Notice tone="warn" title="Claims exceed the approved budget">
          Approved {fmtINR(pos.approvedBudget)}, claimed {fmtINR(pos.claimed)} —{" "}
          <strong>over by {fmtINR(pos.overrun)}</strong>. Claims aren&apos;t blocked; this is flagged for every approver.
        </Notice>
      )}

      {isOverdue && pending && (
        <Notice tone="warn" title={`Pending ${daysPending} day${daysPending === 1 ? "" : "s"} at ${pending.approverOrg.name}`}>
          This is a soft reminder, not a block — {pending.approverOrg.name} can still approve, return, or reject any
          time. It&apos;s flagged because it&apos;s past the configured {slaThresholdDays}-day turnaround target
          (Settings → Turnaround reminder).
        </Notice>
      )}

      <Panel title="Session details">
        <p className="whitespace-pre-wrap text-ink-700">{e.agenda}</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-soft pt-5 text-sm md:grid-cols-4">
          <div>
            <dt className="text-ink-400">Campus</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {e.campusScope === "BOTH" ? "Both" : e.campusScope === "HYDERABAD" ? "Hyderabad" : "Mohali"}
            </dd>
            <dd className="mt-0.5"><CampusChip name={e.campus.name} /> <span className="text-xs text-ink-400">funds this</span></dd>
          </div>
          <div>
            <dt className="text-ink-400">Mode</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">{e.mode === "IN_PERSON" ? "In-person" : "Online"}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Date &amp; time</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {e.sessionAt ? e.sessionAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
            </dd>
            <dd className="mt-0.5 text-xs text-ink-400">{leadTimeLabel(e.speakerClass, e.mode)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Expected students</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{e.expectedStudents ?? "—"}</dd>
          </div>
          {e.registrationLink && (
            <div className="col-span-2">
              <dt className="text-ink-400">Registration</dt>
              <dd className="mt-0.5 truncate">
                <a href={e.registrationLink} target="_blank" className="font-semibold text-accent-700 hover:underline">
                  {e.registrationLink}
                </a>
              </dd>
            </div>
          )}
        </dl>
      </Panel>

      {(e.speakerName || e.speakerRequirements) && (
        <Panel title="Speaker details">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
            <div>
              <dt className="text-ink-400">Name</dt>
              <dd className="mt-0.5 font-semibold text-ink-900">{e.speakerName ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-400">Designation</dt>
              <dd className="mt-0.5 font-semibold text-ink-900">{e.speakerDesignation ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-400">Classification</dt>
              <dd className="mt-0.5"><Badge tone="accent">{SPEAKER_LABEL[e.speakerClass]}</Badge></dd>
            </div>
          </dl>
          {e.speakerRequirements && (
            <div className="mt-5 border-t border-line-soft pt-4">
              <div className="text-sm text-ink-400">Requirements</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{e.speakerRequirements}</p>
            </div>
          )}
        </Panel>
      )}

      {e.isMultiClub && (
        <CoOwnersPanel
          eventId={e.id}
          leadOrgName={e.leadOrg.name}
          leadShare={100 - e.coOwners.reduce((s, c) => (c.acceptanceStatus === "ACCEPTED" ? s + c.sharePercentage : s), 0)}
          eventStatus={e.status}
          coOwners={e.coOwners.map((c) => ({
            id: c.id,
            orgName: c.org.name,
            sharePercentage: c.sharePercentage,
            acceptanceStatus: c.acceptanceStatus,
            canRespond: canSubmitFor(v, c.orgId),
          }))}
        />
      )}

      {e.isMultiClub ? (
        <Panel title="Budget by participating club">
          <p className="mb-4 -mt-1 text-sm text-ink-500">
            Each accepted co-owner reserves and claims against its own budget, in proportion to its committed share —
            not the lead club&apos;s.
          </p>
          <div className="space-y-4">
            {participantBalances.map((p) => (
              <div key={p.orgId} className="rounded-lg border border-line-soft p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-semibold text-ink-900">
                    {p.org?.name} {p.isLead && <span className="font-normal text-ink-400">(lead)</span>}
                  </span>
                  <span className="tabular text-sm text-ink-500">{p.sharePercentage.toFixed(1)}% share</span>
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
                  <div>
                    <dt className="text-ink-400">Org available</dt>
                    <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(p.balance.available)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-400">This event&apos;s share</dt>
                    <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(p.claimPos.approvedBudget)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-400">Claimed</dt>
                    <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(p.claimPos.claimed)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-400">Status</dt>
                    <dd className="mt-0.5">
                      {p.claimPos.isOverrun ? (
                        <Badge tone="warn">over by {fmtINR(p.claimPos.overrun)}</Badge>
                      ) : (
                        <Badge tone="good">within share</Badge>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </Panel>
      ) : (
      <Panel title={`${e.leadOrg.name}'s budget`}>
        <p className="mb-4 -mt-1 text-sm text-ink-500">
          Context for whoever&apos;s reviewing this — not just this session&apos;s own ask.
        </p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-4">
          <div>
            <dt className="text-ink-400">Allotted</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(orgBalance.allotted)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Reserved (all sessions)</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(orgBalance.approved)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Spent</dt>
            <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(orgBalance.used)}</dd>
          </div>
          <div>
            <dt className="text-ink-400">Available</dt>
            <dd className={`tabular mt-0.5 font-semibold ${orgBalance.available < 0 ? "text-bad-700" : "text-good-700"}`}>
              {fmtINR(orgBalance.available)}
            </dd>
          </div>
        </dl>
      </Panel>
      )}

      <Panel title="Budget estimates">
        <div className="space-y-2.5">
          {lines.map((l) => (
            <div key={l.label} className="flex items-center justify-between text-sm">
              <span className="text-ink-700">{l.label}</span>
              <span className="tabular font-semibold text-ink-900">{fmtINR(l.value)}</span>
            </div>
          ))}
          {e.budgetAdditionalNote && (
            <p className="rounded-md bg-paper px-3 py-2 text-xs text-ink-500">{e.budgetAdditionalNote}</p>
          )}
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="font-bold text-ink-900">Estimated total</span>
            <span className="tabular text-lg font-bold text-navy-800">{fmtINR(e.estimatedTotalExpense)}</span>
          </div>
        </div>
        {e.status === "APPROVED" && (
          <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-line-soft pt-4 text-sm">
            <div>
              <dt className="text-ink-400">Still reserved</dt>
              <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(reserved)}</dd>
            </div>
            <div>
              <dt className="text-ink-400">Claimed</dt>
              <dd className="tabular mt-0.5 font-semibold text-ink-900">{fmtINR(pos.claimed)}</dd>
            </div>
            <div>
              <dt className="text-ink-400">Claims filed</dt>
              <dd className="tabular mt-0.5 font-semibold text-ink-900">{e.reimbursementRequests.length}</dd>
            </div>
          </dl>
        )}
      </Panel>

      <Panel title="Approval chain">
        <ApprovalChainView
          steps={e.approvalSteps}
          note="Any active member of the approving organisation can act. An organisation never approves its own request — that step is skipped."
        />
      </Panel>

      {canAct && pending && <ApprovalStepActions stepId={pending.id} orgName={pending.approverOrg.name} />}

      {canEdit && (
        <Notice tone="warn" title="Returned for revision">
          Edit the session and resubmit.{" "}
          <Link href={`/events/${e.id}/edit`} className="font-bold underline">
            Edit &amp; resubmit
          </Link>
        </Notice>
      )}

      {(canClaim || canClose) && (
        <div className="flex flex-wrap gap-2">
          {canClaim && <LinkButton href={`/reimbursements/new?eventId=${e.id}`}>File a claim against this session</LinkButton>}
          {canClose && <CloseEventButton eventId={e.id} residual={reserved} />}
        </div>
      )}

      {e.reimbursementRequests.length > 0 && (
        <Panel title="Claims against this session">
          <ul className="space-y-2">
            {e.reimbursementRequests.map((r) => (
              <li key={r.id}>
                <Link href={`/reimbursements/${r.id}`} className="flex items-center justify-between rounded-md border border-line px-4 py-2.5 text-sm hover:bg-paper">
                  <span>
                    <span className="tabular font-semibold text-ink-900">{fmtINR(r.amount)}</span>
                    {e.isMultiClub && <span className="ml-2 text-ink-400">— filed by {r.org.name}</span>}
                  </span>
                  <Badge>{r.status.replaceAll("_", " ").toLowerCase()}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {(e.status === "APPROVED" || e.status === "CLOSED") && isParticipantOrAdmin && (
        <EventReportPanel
          eventId={e.id}
          canEdit={canEditReport}
          report={
            e.report
              ? {
                  memoObjective: e.report.memoObjective,
                  memoDiscussion: e.report.memoDiscussion,
                  memoOutcome: e.report.memoOutcome,
                  attendanceSheetLink: e.report.attendanceSheetLink,
                  photosLink: e.report.photosLink,
                  recordingLink: e.report.recordingLink,
                  driveFolderUrl: e.report.driveFolderUrl,
                }
              : null
          }
          attachments={e.attachments.map((a) => ({
            id: a.id,
            category: a.category,
            fileName: a.fileName,
            sizeBytes: a.sizeBytes,
            uploadedByName: a.uploadedBy.name,
            uploadedAt: a.uploadedAt.toISOString(),
            storage: a.storage,
          }))}
        />
      )}
    </div>
  );
}
