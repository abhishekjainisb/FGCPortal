/**
 * The org structure from spec Section 2 — shared between prisma/seed.ts
 * (full dev/demo seed, destructive, includes fake users) and
 * prisma/seed-production.ts (structure only, non-destructive, no fake
 * users). Pulled out to one file so the two scripts can't drift apart on
 * what "the 60 student bodies" actually means.
 */
export const GSB_COUNCILS = ["FGC", "AAC", "ALC", "SLC", "CAC", "OSC", "MCC"];

export const PROFESSIONAL_CLUBS = [
  "Business Analytics Club",
  "Business Technology Club",
  "Consulting Club",
  "Entrepreneurship & Venture Capital Club",
  "Finance Club",
  "Marketing Club",
  "Net Impact Club",
  "Operations Management Club",
  "Public Speaking Club",
  "Senior Executive Club",
  "Women in Business Club",
];

export const SOCIAL_CLUBS = [
  "Arts & Creativity Club",
  "Dance Club",
  "Fashion and Lifestyle Club",
  "Management and Life Learnings from Ancient Indian Scriptures",
  "Music Club",
  "Photography Club",
  "Quiz Club",
  "Radio Club",
  "Sports Club",
  "Stand-up Comedy Club",
  "Spectrum Club (LGBTQ+ & Neurodivergence Club)",
  "Theatre Club",
];

// Master pool per campus — placeholder figures, confirm the real ones with
// FGC before relying on them for anything beyond initial testing. The
// production seed script sets these to 0 by default instead (see its own
// header comment) precisely so a placeholder number never accidentally
// becomes load-bearing.
export const CAMPUS_POOL: Record<string, number> = {
  Hyderabad: 700000,
  Mohali: 400000,
};
