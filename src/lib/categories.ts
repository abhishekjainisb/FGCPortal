import { ExpenseCategory } from "@/generated/prisma";

/** Category labels + the budget line each maps to, so budget-vs-actual lines up. */
export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  AIRFARE: "Airfare",
  ACCOMMODATION: "Accommodation",
  GIFTS_MEMENTOS: "Gifts / mementos",
  FNB_CATERING: "F&B / catering",
  AV_EQUIPMENT: "AV & equipment",
  TRAVEL_LOCAL: "Travel (local)",
  MISCELLANEOUS: "Miscellaneous",
};

export const CATEGORY_ORDER: ExpenseCategory[] = [
  "AIRFARE",
  "ACCOMMODATION",
  "FNB_CATERING",
  "GIFTS_MEMENTOS",
  "AV_EQUIPMENT",
  "TRAVEL_LOCAL",
  "MISCELLANEOUS",
];

/** Colour per category — reused by every chart so a category reads the same everywhere. */
export const CATEGORY_COLOR: Record<ExpenseCategory, string> = {
  AIRFARE: "#5b8dd0",
  ACCOMMODATION: "#4a7fc1",
  FNB_CATERING: "#a86a2a",
  GIFTS_MEMENTOS: "#c08b45",
  AV_EQUIPMENT: "#6ba644",
  TRAVEL_LOCAL: "#4f9d7a",
  MISCELLANEOUS: "#8a8a94",
};

/** The six itemised budget lines on the event form, in artifact order. */
export const BUDGET_LINES = [
  { key: "budgetAirfare", label: "Airfare", hint: "Return tickets", category: "AIRFARE" },
  { key: "budgetAccommodation", label: "Accommodation", hint: "No. of nights", category: "ACCOMMODATION" },
  { key: "budgetGifts", label: "Gifts / mementos", hint: "Speaker / guest", category: "GIFTS_MEMENTOS" },
  { key: "budgetFnb", label: "F&B / catering", hint: "Refreshments", category: "FNB_CATERING" },
  { key: "budgetAv", label: "AV & equipment", hint: "Rental / hire", category: "AV_EQUIPMENT" },
] as const;
