import type { Tone } from "@/components/ui";

export const eventTone: Record<string, Tone> = {
  PENDING_COOWNER_ACCEPTANCE: "accent",
  PENDING_APPROVAL: "warn",
  APPROVED: "good",
  REJECTED: "bad",
  RETURNED_FOR_REVISION: "warn",
  CLOSED: "neutral",
};

export const reimbTone: Record<string, Tone> = {
  PENDING_APPROVAL: "warn",
  APPROVED_AWAITING_PAYMENT: "accent",
  REJECTED: "bad",
  RETURNED_FOR_REVISION: "warn",
  CLOSED: "good",
};

export const stepTone: Record<string, Tone> = {
  PENDING: "neutral",
  APPROVED: "good",
  REJECTED: "bad",
  RETURNED: "warn",
};

export const eventLabel: Record<string, string> = {
  PENDING_COOWNER_ACCEPTANCE: "Awaiting co-owner sign-off",
  PENDING_APPROVAL: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RETURNED_FOR_REVISION: "Returned for revision",
  CLOSED: "Closed",
};

export const coOwnerTone: Record<string, Tone> = {
  PENDING: "warn",
  ACCEPTED: "good",
  DECLINED: "bad",
};

export const reimbLabel: Record<string, string> = {
  PENDING_APPROVAL: "Awaiting approval",
  APPROVED_AWAITING_PAYMENT: "Approved — awaiting payment",
  REJECTED: "Rejected",
  RETURNED_FOR_REVISION: "Returned for revision",
  CLOSED: "Paid",
};
