/**
 * Which Position values make sense for a given organisation, per spec
 * Section 2.2's leadership structures:
 *   - GSB Council:        1 Director + LCs + volunteers (no President/VP)
 *   - Professional Club:  1 President + 1 VP + LCs + volunteers (no Director)
 *   - Social Club:        same as Professional Club
 * FGC/ASA/CAPD (approval bodies, `approvalTierKey` set) aren't given a
 * leadership shape in the spec at all — and this codebase's own seed data
 * already uses President/LC for FGC (its "club ops" identity, spec 9.1), so
 * approval bodies are kept permissive rather than guessing a structure ISB
 * hasn't specified. Enforced both in the UI dropdown (so Director never even
 * appears as an option for a Professional Club) and server-side in the
 * membership-creation route (so it can't be forced through the API either).
 */
export type PositionKey = "VOLUNTEER" | "MEMBER" | "LC" | "VP" | "PRESIDENT" | "DIRECTOR";

export function allowedPositionsForOrg(org: { type: string; isApprovalBody: boolean }): PositionKey[] {
  if (org.isApprovalBody) {
    return ["VOLUNTEER", "MEMBER", "LC", "VP", "PRESIDENT", "DIRECTOR"];
  }
  if (org.type === "GSB_COUNCIL") {
    return ["VOLUNTEER", "LC", "DIRECTOR"];
  }
  // PROFESSIONAL_CLUB / SOCIAL_CLUB
  return ["VOLUNTEER", "LC", "VP", "PRESIDENT"];
}
