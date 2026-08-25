/**
 * Lead-time rule, from the artifact's banner:
 *   "Approval lead times: Internal — 5 days. External online — 1 week.
 *    External in-person — 3 weeks. Submissions below threshold will be
 *    auto-rejected and returned for resubmission."
 *
 * Read as: lead time is driven by speaker classification × mode. Internal
 * speakers are 5 days regardless of mode; external speakers are 7 days online
 * and 21 days in person (the 3-week figure is echoed by the speaker-requirements
 * warning on the same form).
 *
 * "Auto-rejected and returned for resubmission" is implemented as: the event is
 * created, then immediately set to RETURNED_FOR_REVISION with the reason
 * recorded, rather than refusing the POST. That way the submitter keeps their
 * typing and can just fix the date — which is what "returned for resubmission"
 * implies, and it leaves an audit trail that the rule fired.
 */
import { SpeakerClass, EventMode } from "@/generated/prisma";

export const LEAD_TIME_DAYS = { INTERNAL: 5, EXTERNAL_ONLINE: 7, EXTERNAL_IN_PERSON: 21 } as const;

export function isExternal(speakerClass: SpeakerClass): boolean {
  return speakerClass === "EXTERNAL_INDUSTRY" || speakerClass === "EXTERNAL_ALUMNI";
}

export function requiredLeadDays(speakerClass: SpeakerClass, mode: EventMode): number {
  if (!isExternal(speakerClass)) return LEAD_TIME_DAYS.INTERNAL;
  return mode === "ONLINE" ? LEAD_TIME_DAYS.EXTERNAL_ONLINE : LEAD_TIME_DAYS.EXTERNAL_IN_PERSON;
}

export function leadTimeLabel(speakerClass: SpeakerClass, mode: EventMode): string {
  const d = requiredLeadDays(speakerClass, mode);
  if (d === 5) return "Internal speaker — 5 days";
  if (d === 7) return "External speaker, online — 1 week";
  return "External speaker, in person — 3 weeks";
}

export type LeadTimeCheck = {
  ok: boolean;
  requiredDays: number;
  actualDays: number | null;
  reason?: string;
};

export function checkLeadTime(params: {
  sessionAt: Date | null;
  speakerClass: SpeakerClass;
  mode: EventMode;
  now?: Date;
}): LeadTimeCheck {
  const { sessionAt, speakerClass, mode } = params;
  const now = params.now ?? new Date();
  const requiredDays = requiredLeadDays(speakerClass, mode);

  if (!sessionAt) return { ok: true, requiredDays, actualDays: null };

  const actualDays = Math.floor((sessionAt.getTime() - now.getTime()) / 86_400_000);
  if (actualDays >= requiredDays) return { ok: true, requiredDays, actualDays };

  return {
    ok: false,
    requiredDays,
    actualDays,
    reason: `${leadTimeLabel(speakerClass, mode)} is required, but this session is ${
      actualDays < 0 ? "in the past" : `only ${actualDays} day${actualDays === 1 ? "" : "s"} away`
    }. Move the date to at least ${requiredDays} days out, or change the speaker/mode, then resubmit.`,
  };
}
