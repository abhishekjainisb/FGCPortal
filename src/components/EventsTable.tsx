"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, CampusChip } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { eventTone, eventLabel, stepTone, coOwnerTone } from "@/lib/status";
import SlideOver from "@/components/SlideOver";

const SPEAKER_LABEL: Record<string, string> = {
  INTERNAL_P2P: "Internal — P2P",
  INTERNAL_FACULTY: "Internal — Faculty",
  EXTERNAL_INDUSTRY: "External — Industry expert",
  EXTERNAL_ALUMNI: "External — Alumni",
};

export type EventRow = {
  id: string;
  sessionTitle: string;
  agenda: string;
  status: string;
  estimatedTotalExpense: number;
  leadOrgName: string;
  campusName: string;
  createdByName: string;
  campusScope: string;
  mode: string;
  sessionAt: string | null;
  expectedStudents: number | null;
  registrationLink: string | null;
  speakerName: string | null;
  speakerDesignation: string | null;
  speakerClass: string;
  speakerRequirements: string | null;
  budgetAirfare: number;
  budgetAccommodation: number;
  budgetGifts: number;
  budgetFnb: number;
  budgetAv: number;
  budgetAdditional: number;
  budgetAdditionalNote: string | null;
  approvalSteps: { approverOrgName: string; status: string; actorName: string | null; comment: string | null }[];
  isMultiClub: boolean;
  coOwners: { orgName: string; sharePercentage: number; acceptanceStatus: string }[];
};

export default function EventsTable({ events }: { events: EventRow[] }) {
  const router = useRouter();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = events.find((e) => e.id === previewId) ?? null;

  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-400">
              <th className="px-5 py-3 font-semibold">Session</th>
              <th className="px-5 py-3 font-semibold">Organisation</th>
              <th className="px-5 py-3 text-right font-semibold">Estimate</th>
              <th className="px-5 py-3 font-semibold">Status</th>
              <th className="px-5 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {events.map((e) => (
              <tr
                key={e.id}
                onClick={() => router.push(`/events/${e.id}`)}
                className="cursor-pointer hover:bg-paper"
              >
                <td className="px-5 py-3.5">
                  <span className="font-semibold text-accent-700">{e.sessionTitle}</span>
                  {e.isMultiClub && (
                    <span className="ml-2 rounded-full bg-accent-50 px-2 py-0.5 text-xs font-semibold text-accent-700 ring-1 ring-inset ring-accent-200">
                      Multi-club
                    </span>
                  )}
                </td>
                <td className="px-5 py-3.5">
                  <div className="text-ink-700">{e.leadOrgName}</div>
                  <CampusChip name={e.campusName} />
                </td>
                <td className="tabular px-5 py-3.5 text-right font-semibold text-ink-900">
                  {fmtINR(e.estimatedTotalExpense)}
                </td>
                <td className="px-5 py-3.5">
                  <Badge tone={eventTone[e.status]}>{eventLabel[e.status]}</Badge>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setPreviewId(e.id);
                    }}
                    className="rounded-md border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-700 hover:border-ink-400"
                  >
                    Preview
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SlideOver
        open={!!preview}
        onClose={() => setPreviewId(null)}
        title={preview?.sessionTitle ?? ""}
        subtitle={preview ? `${preview.leadOrgName} · ${preview.campusName}` : undefined}
      >
        {preview && (
          <div className="space-y-6">
            <div>
              <Badge tone={eventTone[preview.status]}>{eventLabel[preview.status]}</Badge>
            </div>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Session</h3>
              <dl className="space-y-2 text-sm">
                <Row label="Agenda" value={preview.agenda} multiline />
                <Row label="Campus scope" value={preview.campusScope} />
                <Row label="Mode" value={preview.mode === "IN_PERSON" ? "In-person" : "Online"} />
                <Row
                  label="Date & time"
                  value={preview.sessionAt ? new Date(preview.sessionAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                />
                <Row label="Expected students" value={preview.expectedStudents ?? "—"} />
                {preview.registrationLink && <Row label="Registration" value={preview.registrationLink} link />}
                <Row label="Raised by" value={preview.createdByName} />
              </dl>
            </section>

            {(preview.speakerName || preview.speakerRequirements) && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Speaker</h3>
                <dl className="space-y-2 text-sm">
                  <Row label="Name" value={preview.speakerName ?? "—"} />
                  <Row label="Designation" value={preview.speakerDesignation ?? "—"} />
                  <Row label="Classification" value={SPEAKER_LABEL[preview.speakerClass] ?? preview.speakerClass} />
                  {preview.speakerRequirements && <Row label="Requirements" value={preview.speakerRequirements} multiline />}
                </dl>
              </section>
            )}

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Budget estimate</h3>
              <dl className="space-y-2 text-sm">
                {preview.budgetAirfare > 0 && <Row label="Airfare" value={fmtINR(preview.budgetAirfare)} />}
                {preview.budgetAccommodation > 0 && <Row label="Accommodation" value={fmtINR(preview.budgetAccommodation)} />}
                {preview.budgetGifts > 0 && <Row label="Gifts / mementos" value={fmtINR(preview.budgetGifts)} />}
                {preview.budgetFnb > 0 && <Row label="F&B / catering" value={fmtINR(preview.budgetFnb)} />}
                {preview.budgetAv > 0 && <Row label="AV & equipment" value={fmtINR(preview.budgetAv)} />}
                {preview.budgetAdditional > 0 && <Row label="Additional" value={fmtINR(preview.budgetAdditional)} />}
                {preview.budgetAdditionalNote && <Row label="Additional — notes" value={preview.budgetAdditionalNote} multiline />}
                <div className="flex items-center justify-between border-t border-line-soft pt-2 font-bold text-ink-900">
                  <span>Total</span>
                  <span className="tabular">{fmtINR(preview.estimatedTotalExpense)}</span>
                </div>
              </dl>
            </section>

            {preview.isMultiClub && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Co-owners</h3>
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-md bg-paper px-3 py-2 text-sm">
                    <span>{preview.leadOrgName} (lead)</span>
                    <span className="tabular text-ink-500">
                      {(100 - preview.coOwners.reduce((s, c) => s + c.sharePercentage, 0)).toFixed(1)}%
                    </span>
                  </div>
                  {preview.coOwners.map((c, i) => (
                    <div key={i} className="flex items-center justify-between rounded-md bg-paper px-3 py-2 text-sm">
                      <span>{c.orgName}</span>
                      <span className="flex items-center gap-2">
                        <span className="tabular text-ink-500">{c.sharePercentage.toFixed(1)}%</span>
                        <Badge tone={coOwnerTone[c.acceptanceStatus]}>{c.acceptanceStatus.toLowerCase()}</Badge>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {preview.approvalSteps.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Approval chain</h3>
                <div className="space-y-2">
                  {preview.approvalSteps.map((s, i) => (
                    <div key={i} className="flex items-center justify-between rounded-md bg-paper px-3 py-2 text-sm">
                      <span>{s.approverOrgName}</span>
                      <Badge tone={stepTone[s.status]}>{s.status.toLowerCase()}</Badge>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <a
              href={`/events/${preview.id}`}
              className="block rounded-md bg-navy-800 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-navy-700"
            >
              Open full page
            </a>
          </div>
        )}
      </SlideOver>
    </>
  );
}

function Row({ label, value, multiline, link }: { label: string; value: string | number; multiline?: boolean; link?: boolean }) {
  return (
    <div className={multiline ? "" : "flex items-start justify-between gap-4"}>
      <dt className="text-ink-400">{label}</dt>
      {link ? (
        <a href={String(value)} target="_blank" className="mt-0.5 block truncate font-semibold text-accent-700 hover:underline">
          {value}
        </a>
      ) : (
        <dd className={`font-semibold text-ink-900 ${multiline ? "mt-0.5 whitespace-pre-wrap" : "text-right"}`}>{value}</dd>
      )}
    </div>
  );
}
