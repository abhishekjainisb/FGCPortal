"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, CampusChip } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/categories";
import { reimbTone, reimbLabel, stepTone } from "@/lib/status";
import SlideOver from "@/components/SlideOver";

export type ReimbursementRow = {
  id: string;
  sessionTitle: string;
  orgName: string;
  campusName: string;
  createdByName: string;
  expenseCategory: string;
  amount: number;
  status: string;
  justification: string;
  receiptLink: string;
  payeeType: string;
  paymentMethod: string;
  payeeName: string;
  upiId: string | null;
  accountNumber: string | null;
  ifscCode: string | null;
  bankName: string | null;
  branchName: string | null;
  approvalSteps: { approverOrgName: string; status: string }[];
};

export default function ReimbursementsTable({ rows }: { rows: ReimbursementRow[] }) {
  const router = useRouter();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = rows.find((r) => r.id === previewId) ?? null;

  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-400">
              <th className="px-5 py-3 font-semibold">Session</th>
              <th className="px-5 py-3 font-semibold">Club</th>
              <th className="px-5 py-3 font-semibold">Category</th>
              <th className="px-5 py-3 text-right font-semibold">Amount</th>
              <th className="px-5 py-3 font-semibold">Status</th>
              <th className="px-5 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => router.push(`/reimbursements/${r.id}`)}
                className="cursor-pointer hover:bg-paper"
              >
                <td className="px-5 py-3.5">
                  <span className="font-semibold text-accent-700">{r.sessionTitle}</span>
                </td>
                <td className="px-5 py-3.5">
                  <div className="text-ink-700">{r.orgName}</div>
                  <CampusChip name={r.campusName} />
                </td>
                <td className="px-5 py-3.5">
                  <Badge>{CATEGORY_LABEL[r.expenseCategory as keyof typeof CATEGORY_LABEL]}</Badge>
                </td>
                <td className="tabular px-5 py-3.5 text-right font-semibold text-ink-900">{fmtINR(r.amount)}</td>
                <td className="px-5 py-3.5">
                  <Badge tone={reimbTone[r.status]}>{reimbLabel[r.status]}</Badge>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setPreviewId(r.id);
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
        title={preview ? fmtINR(preview.amount) : ""}
        subtitle={preview ? `${preview.orgName} · filed by ${preview.createdByName}` : undefined}
      >
        {preview && (
          <div className="space-y-6">
            <div>
              <Badge tone={reimbTone[preview.status]}>{reimbLabel[preview.status]}</Badge>
            </div>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Expenditure</h3>
              <dl className="space-y-2 text-sm">
                <Row label="Session" value={preview.sessionTitle} />
                <Row label="Category" value={CATEGORY_LABEL[preview.expenseCategory as keyof typeof CATEGORY_LABEL]} />
                <Row label="Amount" value={fmtINR(preview.amount)} />
                <Row label="Justification" value={preview.justification} multiline />
                <Row label="Receipt" value={preview.receiptLink} link />
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Payment details</h3>
              <dl className="space-y-2 text-sm">
                <Row label="Pay to" value={preview.payeeType === "VENDOR" ? "Vendor — direct payment" : "Individual — reimbursement"} />
                <Row label="Account holder" value={preview.payeeName} />
                <Row label="Method" value={preview.paymentMethod === "UPI" ? "UPI" : "Bank transfer"} />
                {preview.paymentMethod === "UPI" ? (
                  <Row label="UPI ID" value={preview.upiId ?? "—"} />
                ) : (
                  <>
                    <Row label="Account number" value={preview.accountNumber ?? "—"} />
                    <Row label="IFSC" value={preview.ifscCode ?? "—"} />
                    <Row label="Bank" value={`${preview.bankName ?? "—"}${preview.branchName ? ` — ${preview.branchName}` : ""}`} />
                  </>
                )}
              </dl>
            </section>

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
              href={`/reimbursements/${preview.id}`}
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

function Row({ label, value, multiline, link }: { label: string; value: string; multiline?: boolean; link?: boolean }) {
  return (
    <div className={multiline ? "" : "flex items-start justify-between gap-4"}>
      <dt className="text-ink-400">{label}</dt>
      {link ? (
        <a href={value} target="_blank" className="mt-0.5 block truncate font-semibold text-accent-700 hover:underline">
          {value}
        </a>
      ) : (
        <dd className={`font-semibold text-ink-900 ${multiline ? "mt-0.5 whitespace-pre-wrap" : "text-right"}`}>{value}</dd>
      )}
    </div>
  );
}
