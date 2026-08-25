"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, Field, inputClass, Button, Notice, PillGroup } from "@/components/ui";
import { fmtINR } from "@/lib/format";
import { CATEGORY_LABEL, CATEGORY_ORDER } from "@/lib/categories";
import { useToast } from "@/components/Toast";

type OrgOption = { orgId: string; orgName: string; approvedBudget: number; claimedSoFar: number };
type EventOpt = {
  id: string;
  title: string;
  isMultiClub: boolean;
  /** Every org on this event I'm eligible to file as — usually one, but a
   *  person can hold an LC role in more than one participating club. */
  orgOptions: OrgOption[];
};
type Band = { min: number; max: number | null; tiers: string[] };

type InitialValues = {
  expenseCategory: string;
  amount: string;
  justification: string;
  receiptLink: string;
  payeeType: "INDIVIDUAL" | "VENDOR";
  paymentMethod: "UPI" | "BANK_TRANSFER";
  payeeName: string;
  upiId: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  branchName: string;
};

export default function NewReimbursementForm({
  events,
  bands,
  initialEventId,
  mode = "create",
  reimbursementId,
  initial,
}: {
  events: EventOpt[];
  bands: Band[];
  initialEventId?: string;
  mode?: "create" | "edit";
  reimbursementId?: string;
  initial?: InitialValues;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [eventId, setEventId] = useState(initialEventId ?? events[0]?.id ?? "");
  const [orgId, setOrgId] = useState(events.find((e) => e.id === (initialEventId ?? events[0]?.id))?.orgOptions[0]?.orgId ?? "");
  const [expenseCategory, setExpenseCategory] = useState<string>(initial?.expenseCategory ?? "FNB_CATERING");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [justification, setJustification] = useState(initial?.justification ?? "");
  const [receiptLink, setReceiptLink] = useState(initial?.receiptLink ?? "");

  const [payeeType, setPayeeType] = useState<"INDIVIDUAL" | "VENDOR">(initial?.payeeType ?? "INDIVIDUAL");
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "BANK_TRANSFER">(initial?.paymentMethod ?? "UPI");
  const [payeeName, setPayeeName] = useState(initial?.payeeName ?? "");
  const [upiId, setUpiId] = useState(initial?.upiId ?? "");
  const [accountNumber, setAccountNumber] = useState(initial?.accountNumber ?? "");
  const [ifscCode, setIfscCode] = useState(initial?.ifscCode ?? "");
  const [bankName, setBankName] = useState(initial?.bankName ?? "");
  const [branchName, setBranchName] = useState(initial?.branchName ?? "");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ev = events.find((e) => e.id === eventId);
  const orgOpt = ev?.orgOptions.find((o) => o.orgId === orgId) ?? ev?.orgOptions[0];
  const n = Number(amount);
  const projected = orgOpt ? orgOpt.claimedSoFar + (Number.isFinite(n) ? n : 0) : 0;
  const overrun = orgOpt ? Math.max(0, projected - orgOpt.approvedBudget) : 0;

  const onEventChange = (newEventId: string) => {
    setEventId(newEventId);
    const newEv = events.find((e) => e.id === newEventId);
    setOrgId(newEv?.orgOptions[0]?.orgId ?? "");
  };

  const band = bands.find((b) => b.min === 0) ?? bands[0];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ev || !orgOpt) return;
    setBusy(true);
    setError(null);
    const body = {
      eventId,
      orgId: orgOpt.orgId,
      expenseCategory,
      amount,
      justification,
      receiptLink,
      payeeType,
      paymentMethod,
      payeeName,
      upiId,
      accountNumber,
      ifscCode,
      bankName,
      branchName,
    };
    const res = await fetch(
      mode === "edit" ? `/api/reimbursements/${reimbursementId}` : "/api/reimbursements",
      {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    showToast(mode === "edit" ? "Claim updated and resubmitted for approval." : "Expense request submitted.", "good");
    router.push(`/reimbursements/${mode === "edit" ? reimbursementId : data.id}`);
  };

  if (events.length === 0) {
    return <Notice tone="warn">No approved sessions to claim against yet.</Notice>;
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {error && <Notice tone="bad" title="Couldn&apos;t submit">{error}</Notice>}

      <Panel title="Expenditure form">
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Club name">
              {ev && ev.orgOptions.length > 1 ? (
                <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={inputClass} disabled={mode === "edit"}>
                  {ev.orgOptions.map((o) => (
                    <option key={o.orgId} value={o.orgId}>
                      {o.orgName}
                    </option>
                  ))}
                </select>
              ) : (
                <input value={orgOpt?.orgName ?? ""} readOnly className={`${inputClass} cursor-not-allowed`} />
              )}
            </Field>
            <Field label="Event reference">
              <select
                value={eventId}
                onChange={(e) => onEventChange(e.target.value)}
                className={inputClass}
                disabled={mode === "edit"}
              >
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                    {e.isMultiClub ? " (multi-club)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {ev?.isMultiClub && orgOpt && (
            <p className="-mt-2 text-xs text-ink-500">
              This is a multi-club session — your claim is checked against {orgOpt.orgName}&apos;s own committed
              share ({fmtINR(orgOpt.approvedBudget)}), not the event&apos;s full budget.
            </p>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Expense category">
              <select value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)} className={inputClass}>
                {CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (₹)">
              <input type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required className={inputClass} placeholder="0.00" />
            </Field>
          </div>

          <Field label="Description / justification">
            <textarea value={justification} onChange={(e) => setJustification(e.target.value)} required rows={4} className={inputClass} placeholder="Explain the expense…" />
          </Field>

          <Field label="Receipts & supporting documents" hint="Paste a Drive link. Direct upload lands with the Drive integration in Phase 2.">
            <input value={receiptLink} onChange={(e) => setReceiptLink(e.target.value)} required className={inputClass} placeholder="https://drive.google.com/… (PDF/JPG)" />
          </Field>

          {orgOpt && overrun > 0 && (
            <Notice tone="warn" title="This takes the event over its approved budget">
              Approved: {fmtINR(orgOpt.approvedBudget)} · already claimed: {fmtINR(orgOpt.claimedSoFar)} · this claim:{" "}
              {fmtINR(Number.isFinite(n) ? n : 0)} → <strong>over by {fmtINR(overrun)}</strong>. This does not block the
              claim — every approver in the chain will see this same warning.
            </Notice>
          )}
        </div>
      </Panel>

      <Panel title="Payment details">
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-sm text-ink-700">Pay to</span>
              <PillGroup
                value={payeeType}
                onChange={setPayeeType}
                options={[
                  { value: "INDIVIDUAL", label: "Individual — reimbursement" },
                  { value: "VENDOR", label: "Vendor — direct payment" },
                ]}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-sm text-ink-700">Method</span>
              <PillGroup
                value={paymentMethod}
                onChange={setPaymentMethod}
                options={[
                  { value: "UPI", label: "UPI" },
                  { value: "BANK_TRANSFER", label: "Bank transfer" },
                ]}
              />
            </div>
          </div>

          <Field label={payeeType === "VENDOR" ? "Vendor / account holder name" : "Account holder name"} hint="Exactly as it appears on the bank account.">
            <input value={payeeName} onChange={(e) => setPayeeName(e.target.value)} required className={inputClass} placeholder="Full name" />
          </Field>

          {paymentMethod === "UPI" ? (
            <Field label="UPI ID">
              <input value={upiId} onChange={(e) => setUpiId(e.target.value)} required className={inputClass} placeholder="name@bank" />
            </Field>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Account number">
                <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required className={inputClass} inputMode="numeric" />
              </Field>
              <Field label="IFSC code">
                <input
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  required
                  className={inputClass}
                  placeholder="HDFC0001234"
                  maxLength={11}
                />
              </Field>
              <Field label="Bank name">
                <input value={bankName} onChange={(e) => setBankName(e.target.value)} required className={inputClass} placeholder="HDFC Bank" />
              </Field>
              <Field label="Branch">
                <input value={branchName} onChange={(e) => setBranchName(e.target.value)} className={inputClass} placeholder="Optional" />
              </Field>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Approval chain (auto-routed by amount)">
        <div className="flex flex-wrap items-center gap-2">
          {(band?.tiers ?? []).map((t, i) => (
            <span key={t} className="flex items-center gap-2">
              {i > 0 && <span className="text-ink-400">→</span>}
              <span className="rounded-md border border-line bg-[#fafafb] px-4 py-2.5">
                <span className="block text-sm font-semibold text-ink-900">{t}</span>
                <span className="block text-xs text-ink-400">Every claim, any amount</span>
              </span>
            </span>
          ))}
          <span className="flex items-center gap-2">
            <span className="text-ink-400">→</span>
            <span className="rounded-md border border-good-200 bg-good-50 px-4 py-2.5">
              <span className="block text-sm font-semibold text-good-700">Finance</span>
              <span className="block text-xs text-good-700/70">Final step — offline</span>
            </span>
          </span>
        </div>
        <p className="mt-3 text-xs text-ink-500">
          Reimbursements are never threshold-gated — the full chain signs off regardless of size. Finance sits outside
          this system: they pay, then FGC marks it paid here.
        </p>
      </Panel>

      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Submitting…" : mode === "edit" ? "Update & resubmit" : "Submit expense request"}
        </Button>
      </div>
    </form>
  );
}
