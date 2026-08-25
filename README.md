# ISB Student Body Events & Budget Management Portal — Phase 1 + Phase 2 Build

This is a working implementation of **Phase 1 and Phase 2** from
`isb-club-portal-meta-prompt.md` (Section 11).

**Phase 1**: identity & role assignment, the three-state budget ledger with
audit log, the config-driven event approval workflow, the single-club
reimbursement workflow, a basic admin dashboard, and an on-demand Excel
export.

**Phase 2** (Section 3 below): multi-club event co-ownership with
percentage-split reimbursement (5.5), a post-event repository with real
Google Drive integration (5.3), a scheduled monthly export alongside the
on-demand one (Section 10), and multi-campus scoping for ASA/CAPD — the
last of which turned out to already be fully delivered as part of Phase 1's
own schema-v2 rewrite, so there was nothing left to build there.

Both phases have been built and smoke-tested end-to-end against a real
running server (see "What's been tested" in each phase's section) — not
just compiled. Two real bugs were found and fixed while building Phase 2 —
see Section 3's callouts — neither was cosmetic; both were ledger/access
correctness issues that Phase 1's own test suite happened not to exercise
because Phase 1 never had a second org touching the same event.

It deliberately also pulls two items forward from later phases because the
approval workflow is not usable without them:
- **Rejection / return-for-revision** (spec Section 9.6, listed as Phase 3) —
  approvers need a way to say no, so this shipped now.
- **Approved-vs-used reconciliation with auto-release** (spec Section 9.4) —
  needed for the ledger to stay correct once reimbursements start closing.

What's still not built — annual leadership handover tooling, SLA
escalation beyond a soft reminder, and delegation/backup approvers — is all
genuine Phase 3 scope, detailed in Section 7 below.

---

## 1. Quick start

```bash
cd isb-portal
npm install
npx prisma generate       # regenerates the Prisma client for your machine
npm run dev
```

Open http://localhost:3000 — you'll land on a "pick a demo identity" login
screen (see Section 4 below for why). The SQLite database (`prisma/dev.db`)
ships pre-seeded with:

- Both campuses (Hyderabad, Mohali)
- All 60 student-body instances from Section 2.3–2.5 of the spec (30 per
  campus: 7 GSB councils including FGC, 11 professional clubs, 12 social clubs),
  plus ASA and CAPD as real organisations per campus (64 organisations total)
- The 4 approval-chain config rows (3 event threshold bands + 1 fixed
  reimbursement chain)
- 13 demo users spanning every role in the system (Super Admin; Hyderabad
  and Mohali FGC/ASA/CAPD; Finance Club president/LC/volunteer and
  Photography Club president, both Hyderabad; Consulting Club president,
  Mohali) — see `prisma/seed.ts` for exact emails
- Four clubs with a starting `ALLOTTED` balance: Finance Club (₹1,50,000)
  and Photography Club (₹60,000) in Hyderabad, FGC itself (₹80,000) in
  Hyderabad, and Consulting Club (₹90,000) in Mohali — enough pairs to test
  the Phase 2 multi-club split (Finance + Photography, same campus) without
  reseeding

No events or reimbursements are pre-seeded on either phase — the intent is
for you to raise, approve, and claim against a session yourself rather than
read pre-populated data (see `scripts/test-phase2.ts` if you'd rather watch
it happen via a script than click through it).

To wipe and reseed at any point: `npm run db:reset` (drops the DB, re-runs
migrations, re-runs the seed).

To inspect/edit raw data: `npm run db:studio` (opens Prisma Studio).

---

## 2. What's actually implemented (and proven to work)

### Core financial integrity (the Phase 1 mandate)
- **Append-only budget ledger** (`BudgetLedgerEntry`) — Allotted, Approved,
  Used, exactly as Section 5.1 specifies. Dashboards never read a cached
  total for Approved/Used; they always sum the ledger live (Section 6).
- **Config-driven approval chains** — `ApprovalChainConfig` +
  `ApprovalChainStep` are real, admin-editable database rows
  (`/admin/approval-config`, Super-Admin-only). There is exactly one place
  in the codebase that reads a threshold (`src/lib/approvalChain.ts`);
  nowhere else contains an `if (amount > 50000)`-style check. Changing a
  threshold band takes effect immediately, no deploy.
- **Sequential, role-checked approval** — an approver can only act on the
  earliest still-pending step in the chain, and only if they hold the
  matching role scoped to the request's campus (or globally). Verified by
  test: an ASA step rejected out-of-order, a submitter rejected for
  impersonating an FGC approval.
- **Reject / Return-for-revision** — reject is terminal; return sends the
  request back to the submitter, who can edit and resubmit. Resubmission
  re-resolves the approval chain from scratch, so a revised amount that
  crosses a threshold band gets the correct (possibly longer or shorter)
  chain. Verified by test (a ₹9,000 event returned, resubmitted at
  ₹55,000, correctly grew from a 1-step to a 3-step chain).
- **Overspend guard on reimbursements** — a reimbursement claim cannot
  exceed the event's remaining reserved (Approved) balance once other
  claims against the same event are accounted for. Verified by test (a
  ₹70,000 claim against a ₹60,000 reservation was rejected with the exact
  shortfall numbers).
- **Auto-release on closure** (resolves spec Section 9.4) — when the last
  open reimbursement claim against an event closes, any unused portion of
  the event's reservation is released back to available budget via a
  negative `APPROVED`-type ledger entry, not silently left encumbered.
  Verified by test (₹60,000 reserved, ₹45,000 used, ₹15,000 auto-released,
  final available balance checked out exactly).
- **Self-approval visibility** (resolves spec Section 9.1 — see Section 4
  below) — never blocked, always flagged on the `ApprovalStep` record and
  in the audit log if the approver's own club role ties them to the
  submitting body.
- **Immutable audit log** — every submission, approval decision, budget
  edit, and reimbursement closure writes an `AuditLogEntry`. Viewable at
  `/admin/audit-log`.
- **Excel export** — `/admin/export` (also a button in the admin nav)
  streams a 5-sheet workbook (Student Bodies, Events, Reimbursements,
  Budget Ledger, Audit Log) built live from the database via `exceljs`.

### Workflows / UI
- Dev-mode login (pick a demo user), role-aware nav bar, and a dashboard
  that shows: your own clubs' budget snapshot + quick actions, your
  pending-approval queue (if you hold an approver role), and — for
  approvers/Super Admin — an all-club budget summary table.
- `/events`, `/events/new`, `/events/[id]` — submit, list, and act on event
  requests (approve/reject/return; resubmit if returned; link through to
  file a reimbursement once approved).
- `/reimbursements`, `/reimbursements/new`, `/reimbursements/[id]` — same
  pattern, plus the FGC-only "mark paid/closed" action.
- `/admin/budgets` — all-club ledger summary + FGC/Super-Admin allotment
  editor.
- `/admin/approval-config` — view (and, as Super Admin, edit) the threshold
  bands and their approver sequences.
- `/admin/audit-log` — the audit trail.

### What's been tested
This was exercised with a real running server and real HTTP requests (not
just `tsc`/`next build`), covering: chain resolution at each threshold tier,
out-of-order approval rejection, wrong-role approval rejection, full
3-approver chain walk with ledger reservation, reimbursement overspend
rejection, full reimbursement approval + closure + auto-release
reconciliation (numbers verified exactly), event rejection (terminal),
event return-for-revision + resubmission with chain recomputation across a
threshold boundary, and the Excel export endpoint (valid `.xlsx` produced).
It has **not** been tested through an actual browser session — only via
the API layer the UI calls into. Click through it yourself before trusting
the UI blind.

### User provisioning & OTP-over-email login (added after Phase 1 delivery)

Added on request, ahead of Phase 2. Two related pieces:

- **`/admin/users`** (Super Admin, or any campus's FGC — scoped to their own
  campus the same way budget-editing already is): register a new ISB email
  into the system, place them into a student body or admin body at a
  position, end a membership (turnover/offboarding — sets `endDate`, never
  deletes the row, so past approvals stay attributable), and enable/disable
  an account outright. A user can exist registered-but-unplaced (e.g. right
  after a bulk import, before someone decides where they belong).
- **One-time bulk import** — an "Download template" link produces a
  `.xlsx` with the expected columns (`email, name, campus, organisation,
  position, start_date`) plus a reference sheet of valid campus/org/position
  names; uploading a filled-in copy creates/updates users and memberships
  row by row, skipping bad rows with a specific reason each rather than
  failing the whole batch. Safe to re-run.
- **OTP-over-email login** (`/login`, replacing the dev picker as the
  primary path) — enter your ISB email, get a 6-digit code, enter it to
  sign in. Only emails that already exist as a `User` row (i.e. someone an
  FGC or Super Admin registered) can request a code; deactivated accounts
  are rejected before a code is even generated. Codes are hashed at rest,
  expire in 10 minutes, allow 5 wrong attempts before lockout, and are
  single-use. **There is no real email provider wired up** — see
  `src/lib/mailer.ts` and the env vars documented in `.env`. In this state,
  codes are printed to the server console and also echoed in the API
  response (`OTP_DEBUG_ECHO`, on by default) purely so the flow is testable
  without an inbox; that echo is explicitly insecure and must be turned off
  (or a real provider configured) before any real deployment. The dev
  user-picker still exists as a fallback (`SHOW_DEV_LOGIN`), collapsed
  under a labeled disclosure on the login page, and should be removed
  entirely before go-live.
- This was chosen instead of the Google Workspace SSO the spec originally
  recommended (Section 7/10) — a deliberate simplification, not an
  oversight. If ISB later wants SSO instead of/alongside OTP, that's an
  addition to `src/lib/session.ts`, which every other file already reads
  through — no other file needs to change.
- Tested end-to-end via the API layer, same as the rest of Phase 1: user
  creation, campus-scoped membership assignment (a Hyderabad FGC blocked
  from touching Mohali), full OTP request → wrong-code rejection → correct
  code → replay-of-consumed-code rejection, deactivation blocking a new OTP
  request, and bulk import with a mix of valid rows, an unknown-organisation
  row (skipped with reason), a register-only row (no org given), and a
  cross-campus row correctly rejected for a non-Super-Admin importer.

---

## 3. Phase 2 — multi-club events, Google Drive integration, scheduled export

This is the actual **Phase 2** build from the spec (Section 11): multi-club
event co-ownership and percentage-split reimbursement (5.5), the post-event
repository with real Google Drive integration (5.3), a scheduled monthly
export (Section 10) alongside the existing on-demand one, and multi-campus
scoping for ASA/CAPD — which turned out to already be fully delivered as
part of Phase 1's schema-v2 rewrite (feedback #3/#6: every approval body is
a real, campus-scoped `Organisation`, and `approvalChain.ts` only ever
resolves a tier against the request's own campus). Nothing needed to change
there; it's called out here so it's not mistaken for an oversight.

### Multi-club events and split reimbursement (spec 5.5)

- **Co-ownership workflow.** Raising a session now offers a "multi-club"
  toggle. Each co-owner is invited with a committed `sharePercentage`; the
  lead's own share is never stored — it's `100 − Σ(accepted co-owner
  shares)`, computed in the one place that matters
  (`src/lib/eventParticipants.ts`). The event sits in a new
  `PENDING_COOWNER_ACCEPTANCE` status until every invited co-owner has
  responded — it does not enter the FGC/ASA/CAPD chain until then (spec:
  "must each accept before the request advances to the FGC approval
  stage"). A decline sends the whole event back to the submitter as
  `RETURNED_FOR_REVISION` (reusing the state Phase 1 already built for "a
  human needs to fix something and resubmit") — editing lets the lead drop
  the co-owner, re-split shares, or abandon multi-club entirely; the
  co-owner list is fully replaced on every resubmission rather than diffed.
- **Threshold evaluation is unchanged**: the chain is still resolved against
  the event's *total* combined estimate (spec: "evaluated against the total
  combined expense"), on the lead's own campus. The split only changes
  whose ledger gets reserved, never which tier of approver is required —
  co-owners can be on either campus (a deliberate, flagged decision; the
  spec doesn't say either way, see Section 4's deviations below).
- **Per-participant ledger.** On full approval, `reserveForParticipants()`
  splits the total across every accepted participant's own org, rounded to
  the paisa with the lead absorbing any rounding remainder so the parts
  always sum back to exactly the total. Each participating org can then
  file its *own* reimbursement claim against its *own* share — verified
  with a real 60/40 split (₹20,000 event → ₹12,000 lead reservation /
  ₹8,000 co-owner reservation, claims of ₹10,000 and ₹5,000 respectively,
  both paid out and closed independently, correct residual release on
  event close for *both* orgs, not just the lead's).
- **The 9.5 overrun-validation rule** is implemented consistently with
  Phase 1's existing philosophy (overrun is surfaced, never blocked): every
  claim now shows both the whole-event total (every org's claims vs. the
  full estimate — the check spec 9.5 asked for) and, on a multi-club event,
  that org's own committed share vs. what it's claimed so far. Neither
  replaces the other.
- **A real enforcement gap, found and fixed, not introduced.** Phase 1's
  reimbursement API never actually checked that a claim's `orgId` was the
  event's lead — it only worked because the "new claim" *page* only ever
  offered the lead org as an option. Nothing stopped a crafted request from
  filing a claim under any org the caller happened to hold a role in,
  against any approved event. Now that a second org legitimately needs to
  file claims (spec 5.5), this had to become a real, server-side rule:
  `orgId` must be the event's lead or an **accepted** co-owner, checked in
  `src/app/api/reimbursements/route.ts` against
  `eventParticipants.getEventParticipants()`. Verified by test (an FGC
  member — a real LC, not a random user — correctly rejected with a 403
  when trying to file against an event FGC had no part in).
- **A second real bug, found and fixed while building this.**
  `budgetLedger.recordPayout()` released a reimbursement's reservation by
  summing the *whole event's* `APPROVED` ledger entries, not the specific
  org's own. In Phase 1 this never showed up because every reimbursement's
  org was always the event's lead — the only org ever able to reach that
  code path. The moment a second org can file its own claim, this would
  have released (or over-released) reservations that belong to a different
  org entirely, silently corrupting that org's ledger. `getEventReservation()`
  now takes an optional `orgId` to scope it, and every call site that
  matters (`recordPayout`, the residual-release-on-close path) passes it.
  Verified by test: closing the Photography Club's ₹5,000 claim reduced
  *only* Photography's reservation, not Finance Club's.
- **A third bug, found during Postgres migration, not during the original
  build.** `prisma/seed.ts`'s reset sequence never deleted `Attachment`
  rows before deleting `User` rows. SQLite's connector never enforced this
  strictly enough to notice (and every reset during Phase 2 development
  used `prisma migrate reset`, which recreates the database from scratch
  rather than exercising `seed.ts`'s own delete-then-recreate logic at
  all). Postgres does enforce it — `uploadedById` is `ON DELETE RESTRICT`
  — so the first time this ran against Postgres with any attachment in the
  database, it failed outright rather than corrupting anything. Fixed by
  adding the missing `attachment.deleteMany()` in the right order; see
  `DEPLOYMENT.md`'s "before you start" section for the full story and the
  other things fixed specifically to make this deployable — including
  wiring up Prisma's `directUrl` for Neon's pooled-vs-direct connection
  split, which the schema didn't originally distinguish at all.

### Google Drive integration (spec 5.3)

- **Real integration, with a flagged dev-mode fallback** — same pattern as
  `session.ts` (auth) and `mailer.ts` (email): `src/lib/driveClient.ts`
  uploads through a real Google service account when
  `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` /
  `GOOGLE_DRIVE_PARENT_FOLDER_ID` are set (see `.env` for the exact
  variables and the Shared-Drive quota gotcha explained there), and falls
  back to local disk under `.data/uploads/` when they aren't — which is the
  state this ships in, since there's no real Google Cloud project or
  ISB Workspace tenant available inside this build session (the same
  limitation flagged for SSO in Phase 1's `session.ts`).
- **Not just links — actual uploads**, per the spec's explicit "requires
  Google Drive API integration, not just manual upload-and-link": the
  post-event report panel (`EventReportPanel.tsx`) uploads attendance
  sheets, photos, and other files through `/api/events/[id]/attachments`,
  which creates (and reuses) one Drive folder per event. Manual-paste link
  fields still exist alongside uploads for whoever'd rather paste an
  existing link (or for a recording, which is usually too large to sensibly
  upload) — this is additive, not a replacement.
- **Extended to reimbursement receipts**, on top of what spec 5.3 literally
  asked for — Phase 1's own `NewReimbursementForm.tsx` had already left the
  hint ("Direct upload lands with the Drive integration in Phase 2"), so
  `/api/reimbursements/[id]/attachments` does the same thing for receipts,
  sharing the same per-event Drive folder as the report uploads.
- **Access control is real, not cosmetic (spec 9.11).** No uploaded file
  ever gets a bare "anyone with the link" URL, on Drive or off it — every
  read goes through an authenticated proxy
  (`/api/events/[id]/attachments/[attachmentId]`,
  `/api/reimbursements/[id]/attachments/[attachmentId]`) that re-checks the
  caller's authority on every request: a participant org's own members
  (lead or accepted co-owner), that campus's FGC/ASA/CAPD, or Super Admin.
  This was written with Spectrum Club (LGBTQ+ & Neurodivergence Club)
  specifically in mind, per the spec's own callout — verified by test (a
  co-owner's member could download a file; an unrelated Mohali club's
  president, hitting the same URL, got a 403). Report memo edits are
  further restricted to the **lead** org only (spec 5.5 rule #7: "one club
  must be designated lead — owns the memo") — verified by test (a co-owner
  trying to edit the memo also got a 403).
- **A pre-existing observation, not a Phase 2 change**: the event detail
  page itself has no org/campus filter on who can view it at all (any
  logged-in user who has the URL can open any event) — only the *list* page
  is scoped. The new attachment routes deliberately do NOT inherit that
  looseness; they're scoped independently as described above. Worth fixing
  the underlying page-level gap at some point, but that's a Phase 1 surface
  this build didn't touch, flagged rather than silently patched.

### Scheduled monthly export (spec Section 10)

- **Same output, two triggers.** The Excel-building logic moved out of the
  on-demand export route and into `src/lib/exportWorkbook.ts`, so the
  monthly job produces byte-for-byte the same workbook as the "export now"
  button — verified by test (the on-demand route still returns a valid
  `.xlsx`; `file` confirms "Microsoft Excel 2007+").
- **Two ways to wire up the schedule, since the hosting platform is still
  an open question (spec 9.12):**
  1. `/api/cron/monthly-export` — any HTTP-capable scheduler (Vercel Cron,
     see `vercel.json`; `cron-job.org`; a GitHub Actions scheduled
     workflow; a plain `curl` line in a traditional crontab) hits this
     once a month with a shared secret, either as
     `Authorization: Bearer <CRON_SECRET>` or `?token=<CRON_SECRET>`.
  2. `scripts/run-scheduled-export.ts` — calls the same
     `buildExportWorkbook()` directly, no HTTP or running server required,
     for a traditional crontab/systemd-timer on self-hosted infrastructure.
     Both write an `ExportSnapshot` row (`triggeredBy: SCHEDULED`) and
     upload to Drive if configured, local disk otherwise — same fallback
     as every other file in this build.
- **Fails closed.** If `CRON_SECRET` isn't set at all, the route refuses to
  run rather than sitting there unauthenticated — verified by test (no
  token configured → 501; wrong token → 401; correct token → 200, file
  written, snapshot row created).
- **Export history is now visible in-app** — a new panel on `/reports`
  lists every `ExportSnapshot` (manual and scheduled), specifically so an
  admin can confirm the recurring job is actually firing instead of trusting
  a cron entry silently.

### What's been tested

Same bar as Phase 1: exercised against a real running server via real HTTP
requests, not just `tsc`/`next build`. See `scripts/test-phase2.ts` — a
46-check smoke test covering everything described above (multi-club
creation → co-owner accept with wrong-org rejection → chain resolution →
per-org ledger split → participant-enforcement rejection → dual-claim
approval and payout → per-org residual release on event close →
decline-and-resubmit → share-validation rejections → Drive upload/report
memo permissions → authorized/unauthorized attachment download → both
export paths). Run it yourself against a seeded, running instance:

```bash
npm run db:reset          # fresh seed
npm run dev                # or: npm run build && npm start
BASE_URL=http://localhost:3000 npx tsx scripts/test-phase2.ts
```

It has **now also been clicked through in an actual headless browser**
(Playwright), not just proven at the API layer — see the addendum at the
end of this section. The gap flagged in an earlier draft of this README
("the API layer is proven, the UI wiring has not been visually verified")
is closed for the core Phase 2 flow.

### Addendum: browser-driven verification (Playwright)

Everything above was originally verified only via direct HTTP calls
(`scripts/test-phase2.ts`). A follow-up pass drove the actual rendered UI
in a real (headless) Chromium browser — clicking buttons, filling forms,
reading rendered text — covering the single most important path end to
end: **Finance Club president raises a multi-club event → toggles
multi-club, adds Photography Club at a 40% share → submits → Photography
Club's president opens the event and clicks Accept → FGC approves →
ASA approves → the per-participant budget panel renders the correct
60%/40% split with correct rupee amounts (₹12,000 / ₹8,000 on a ₹20,000
event) → Finance Club president writes a report memo and uploads a file
through the actual file-picker → Super Admin opens Reports and sees the
export-history panel.** All 22 checks passed, confirmed against screenshots
at every step (not just DOM text matches) — the co-owner picker's live
share-sum validation, the co-owner accept button, the approval buttons, the
per-org budget breakdown, and the file upload/list UI all render and behave
as designed. Two of the initial assertions in that script produced false
negatives from React's `<!-- -->` text-node separators splitting a
substring across a JSX expression boundary in raw HTML — not a product
bug, just a reminder that `page.content()` and `page.inner_text()` are not
interchangeable for this kind of check. The corrected script isn't
committed to the repo (it's a one-off Playwright script, not part of the
maintained test suite), but the finding stands: the UI works as built.

A second browser pass closed the remaining gaps this section originally
called out: the **co-owner decline path** (invite → decline → lead sees
"Returned for revision" → opens the edit form, which correctly pre-fills
the existing declined co-owner and the multi-club checkbox as checked →
lead unchecks multi-club to drop it entirely → resubmits → event re-enters
the normal single-club approval flow with the Co-owners panel gone, exactly
as it should), and the **reimbursement filing + receipt upload UI**
(the `/reimbursements/new` form's event/org pickers, submitting a claim,
landing on the claim detail page, and uploading a receipt file through the
real file picker, which then appears in the "Receipt uploads" panel). 18
more checks, all passed. Still not browser-driven: the reimbursement form's
org-picker specifically in the case where one person is eligible to file as
more than one participant on the same multi-club event (no seeded demo user
happens to hold a role in two clubs on the same event, so this remains
API-verified only, per `scripts/test-phase2.ts`), and the scheduled-export
admin surfaces beyond the history panel (the cron endpoint itself is
tested directly over HTTP, not through any UI, since it has none).

---

## 4. Second round: UX/PM-lens fixes (on request, after user-management)

- **Pending-count badges on nav tabs.** "Events approval" and "Reimbursement" now
  show a number — pending approvals where you're the next approver, *plus*
  your own returned-for-revision items needing a fix. Both count toward the
  same badge, since both are "you need to click here." See
  `src/lib/pendingCounts.ts`.
- **Toast notifications.** A top-right, auto-fading confirmation
  (`src/components/Toast.tsx`, wrapped around the whole app in `layout.tsx`)
  now fires on: event/reimbursement submission, edit/resubmission, every
  approve/reject/return decision, event/reimbursement closure, budget pool
  and allotment edits, approval-threshold edits, and every user-management
  action (create, enable/disable, membership add/end, bulk import summary).
- **Reimbursement edit-on-return, which genuinely didn't exist before.**
  `/reimbursements/[id]/edit` is new. The backend `PATCH` endpoint was
  already there and untouched by any UI — there was no way to reach it.
  The detail page also didn't show a "returned for revision" banner at all
  (the parallel event page did); both are fixed now.
- **Bonus bug fix, same family:** the event detail page has linked to
  `/events/[id]/edit` since Phase 1, but that page was never built — every
  click 404'd. Built now, reusing the create form in an edit mode (locked
  organisation, pre-filled fields, `PATCH` instead of `POST`).
- **Position options scoped to organisation type.** Spec Section 2.2:
  GSB Councils get Director/LC/Volunteer, Professional and Social Clubs get
  President/VP/LC/Volunteer — no more Director showing up as an option for
  a Professional Club. FGC/ASA/CAPD (approval bodies) are kept permissive
  since the spec never gives them a leadership shape, and this codebase's
  own seed data already has FGC using President — enforced both in the
  `/admin/users` dropdown and server-side in the membership-creation route
  and bulk importer, not just hidden in the UI (`src/lib/orgPositions.ts`).
- **Audit log page.** `/admin/audit-log` — every `AuditLogEntry`, most
  recent first, filterable by entity type, visible to Super Admin/FGC/ASA/
  CAPD or anyone with user-management access. This was referenced nowhere
  in the UI before (no page existed at all, despite every mutation already
  writing audit rows) — specifically requested for the user-management
  actions, but shows everything since the underlying table already tracks
  everything. Not campus-scoped (a deliberate simplification, flagged, not
  silent — audit entries don't carry a campus column, and this is a small
  system).
- **Budget context visible through the approval lifecycle.** The event
  detail page now shows the club's overall Allotted/Reserved/Spent/
  Available balances (not just this one event's estimate) — visible to
  submitters and every approver, always, not gated behind `APPROVED`
  status. The reimbursement detail page now has a persistent "Budget for
  this session" panel (Approved / Claimed so far / Remaining), instead of
  only surfacing budget numbers when there's an overrun warning.

---

## 6. Third round: list UX, in-place preview, soft SLA, live updates, and a real bug fix

- **Console error fixed.** `CampusBudgetPanel.tsx` mapped rows with a shorthand
  `<>...</>` fragment carrying the `key` on the inner `<tr>` instead of the
  fragment itself — React never saw a key on the list item, hence "Each
  child in a list should have a unique key prop." Switched to
  `<Fragment key={o.id}>`. Also fixed while in there: the events list's
  session-name link used `text-brand-700`, a Tailwind class that was never
  defined in this project's tokens (only `navy`/`ink`/`accent`/`good`/`bad`
  exist) — harmless-looking but silently unstyled text.
- **Whole-row click.** Events and reimbursement list rows now navigate to
  the detail page from anywhere in the row, not just the session-title
  text. Rebuilt as client components (`EventsTable.tsx`,
  `ReimbursementsTable.tsx`) since row-level `onClick` navigation needs
  `useRouter`, but they still receive their data from the existing
  server-rendered list pages — no new fetch.
- **In-place "Preview" drawer.** Every row also has a *Preview* button
  (`stopPropagation`'d so it doesn't also trigger the row navigation) that
  opens a right-side slide-over (`SlideOver.tsx`) showing every field on
  the submitted form — session/speaker/budget breakdown for events,
  expenditure/payment details for reimbursements — plus the approval
  chain's current state, without leaving the list. Available to anyone who
  can already see that row (i.e. every approver at any tier, and the
  submitter), since it's the same data the full detail page shows, just
  reachable without navigating away. A "Open full page" link at the bottom
  goes to the real detail page for anyone who wants to act on it.
- **Soft, configurable turnaround reminders.** New `SlaSetting` table (one
  row per request type), editable at Settings → "Turnaround reminder"
  (`SlaConfigPanel.tsx`). When a request has been sitting at its *current*
  pending step longer than the configured number of days, the detail page
  shows a `Notice` — explicitly labeled "soft reminder, not a block" — and
  nothing else changes: no blocking, no auto-escalation, no emails. Days
  are computed from the previous step's `actedAt` (or the request's
  `createdAt` for the first step) via `src/lib/sla.ts`. Defaults: 2 days
  for events, 3 for reimbursements, both changeable in-app.
- **Live updates without a manual refresh.** `NavBar.tsx` now polls
  `/api/pending-counts` every 8 seconds. If either count increases since
  the last poll, it fires a toast ("N new event(s)/reimbursement(s)
  awaiting your action") and calls `router.refresh()` so any list or
  detail page the person has open picks up the new row automatically —
  verified with a real two-session test: an FGC member's count went
  `1 → 2` the moment a Finance Club president submitted a new event in a
  separate session, which is exactly what the poller detects and reacts
  to. This is polling, not a websocket/SSE push — the right tradeoff for a
  system this size (hundreds of requests/year) rather than standing up
  push infrastructure, but worth knowing if traffic ever grows enough that
  8-second staleness stops being acceptable.

---

## 7. What's explicitly NOT built yet (by design, not oversight)

Per the spec's own Phase 1/2/3 split (Section 11). Multi-club events,
Google Drive integration, and the scheduled export were all Phase 2 items
listed here in the original cut of this README — they're built now
(Section 3 above) and removed from this list. Two corrections to older
entries below, made while updating this section: they referred to
`UserRoleAssignment`/`ASA_APPROVER`, names from the v1 schema before the
schema-v2 rewrite (Section 5) replaced role-assignment rows with real
campus-scoped organisation membership — corrected to the actual field/model
names below.

- **Annual leadership handover tooling** (9.2) — `OrgMembership.endDate`
  is fully wired into every permission check (`getViewer()` only counts a
  membership whose `endDate` is null or still in the future), so the
  *mechanism* for turnover works. There's no bulk "handover" UI yet to
  deactivate a whole outgoing team and activate the incoming one in one
  action — today that's one manual edit per person (via Prisma Studio or a
  future admin screen).
- **SLA reminders are soft-only, not escalation** (9.9) — Phase 1's "Third
  round" (Section 6 above) already built a configurable turnaround
  reminder that flags a stuck request past N days. What's still not built
  is anything the spec's gap technically also covers: automatic
  re-routing, reassignment, or email/notification escalation when a
  request sits unactioned. Today it's a visible flag on the page, nothing
  more.
- **Delegation/backup approvers** (9.8) — not built; if the only person
  holding membership in, say, ASA for a campus is unavailable, the chain
  genuinely stalls, exactly as the spec flagged.

---

## 4. Deliberate deviations from the spec — read this before treating the
   schema as gospel

The spec document (Section 0) explicitly asked for gaps to be flagged
rather than silently resolved. Same principle applied here for the
*implementation* choices a builder has to make that the spec didn't
(or couldn't, without ISB's input):

> **Correction (Phase 2):** items 1, 2, and 5 below describe the schema as
> it stood at an earlier draft (`StudentBody`, `UserRoleAssignment`, a
> `Role` table, an assignable `FGC_APPROVER` role, a `selfApprovalFlag`
> column). `schema.prisma`'s own header comment documents the rewrite that
> replaced all of that: `Organisation` (with `approvalTierKey`),
> `OrgMembership`, and self-approval implemented as a skipped chain step
> rather than a flagged one — see `src/lib/approvalChain.ts`'s "SELF-APPROVAL
> IS DESIGNED OUT" comment. The *decisions* described below (self-approval
> policy, config table shape, etc.) are still accurate; only the field/model
> names are outdated. Left as-is below rather than rewritten, so the
> historical record of what was decided and why stays intact — read the
> code comments at the cited file paths for the current names.

1. **Auth is a stand-in, not real SSO.** Section 7/10 call for Google
   Workspace SSO restricted to the ISB email domain. Standing that up needs
   a real Google Cloud OAuth client and confirmation of ISB's actual
   Workspace domain/tenant — neither of which is available without ISB's
   IT team. What's here instead: a cookie-based "pick a user" dev login
   (`src/lib/session.ts`, `src/app/login/`). Every permission check reads
   from `getCurrentUser()`, so swapping in real SSO is a one-file change —
   see the comment at the top of `session.ts` for the exact steps
   (`next-auth` + `GoogleProvider` with `hd` set to the confirmed domain).
2. **`Role` is an enum, not its own database table.** The spec's `Role`
   entity (Section 3) had only `name` + `scope`, and scope genuinely varies
   per *assignment*, not per role definition — so scope lives entirely on
   `UserRoleAssignment` (`studentBodyId`/`campusId`, both nullable). This is
   functionally identical to the spec's "roles are data, not code" intent;
   it just removes a redundant join table. See the header comment in
   `prisma/schema.prisma`.
3. **`ApprovalChainConfig` gained a `requestType` field** the spec's table
   didn't list. Without it, there's no way for one config table to also
   drive the reimbursement chain (always FGC→ASA→CAPD, Section 5.4) — this
   change is what let one engine (`src/lib/approvalChain.ts`) serve both
   workflows instead of special-casing reimbursements with an if-statement,
   which is a *closer* fit to Section 1's "config, not code" mandate than
   the original schema would have produced as written.
4. **`required_approvers`** (an ordered list in the spec) became its own
   `ApprovalChainStep` table instead of a JSON/array column — relational,
   queryable, and consistent with the spec's own stated preference for
   Postgres-style relational integrity (Section 10) over document blobs.
5. **Section 9.1 (FGC's dual identity) is resolved, not left open**: FGC is
   seeded once as a `StudentBody` (a club, like any other, that can submit
   its own events) and `FGC_APPROVER` is a separate `Role`, assignable to
   any user. The spec asked explicitly "do they self-approve?" — the
   answer implemented here is **yes, self-approval is permitted, but it is
   never silent**: every `ApprovalStep` carries a `selfApprovalFlag`
   computed at the moment of the decision (true if the approver's own
   club-role ties them to the submitting body), shown on the event page
   and written to the audit log. This was a judgment call, not something
   the spec mandated either way — if ISB wants self-approval hard-blocked
   instead, that's a small change in
   `src/app/api/approval-steps/[stepId]/act/route.ts`.
6. **Section 9.4 (Approved-vs-Used reconciliation) is resolved as: auto-release
   the unused difference back to available budget once all open claims
   against an event are closed; overspend beyond the reserved amount is
   blocked outright at submission time** (no "request more budget" revision
   flow exists in Phase 1 — that would need its own workflow and is a
   reasonable Phase 2 addition, not built here).
7. **Approval-config editing is restricted to Super Admin**, not opened to
   FGC/ASA/CAPD approvers. The spec's permission matrix (Section 4) doesn't
   list this action at all; grouping it with "manage users" (also
   Super-Admin-only) was a judgment call given how high-leverage this
   control is. Easy to loosen — see the comment in
   `src/app/api/admin/approval-config/[id]/route.ts`.
8. **Currency: INR, hardcoded in the formatter** (`src/lib/format.ts`).
   Confirmed nowhere in the original brief (spec Section 9.10) — this is
   still an assumption, just now a very visible one (search for `fmtINR`
   if it needs to change).
9. **Every club is seeded on both campuses** (60 total student bodies).
   The spec itself flags this as the maximal assumption (Section 2.6) —
   prune via `/admin` (currently via Prisma Studio; no delete-club UI yet)
   if some clubs don't actually run on both campuses.
10. **Co-owners can be on either campus, not just the lead's** (Phase 2,
    spec 5.5). The spec doesn't say either way — schema.prisma's own Phase 1
    comment flagged this exact question as needing a rule once multi-club
    was built ("If cross-campus cost-sharing is actually needed, that's the
    multi-club split (Phase 2) and needs a rule"). Decided: yes, allowed.
    The approval chain still resolves against the lead's own campus only
    (no dual/parallel chains) — only the budget reservation is genuinely
    per-org, regardless of which campus that org is on. If ISB wants
    co-ownership restricted to same-campus clubs only, that's a filter in
    the co-owner picker (`NewEventForm.tsx`) plus a check in
    `validateCoOwners()` (`src/lib/eventParticipants.ts`).
11. **`EventCoOwner.acceptanceStatus` is an enum, not the spec's free-text
    string** — consistent with every other status field in this codebase
    already being one (see the schema header's own reasoning for
    `ApprovalStepStatus`/`EventStatus`). A typo'd string couldn't silently
    wedge a co-owner in limbo.
12. **Uploaded files (`Attachment`) are modelled on `Event`/
    `ReimbursementRequest` directly, not nested under `EventReport`** as the
    spec's entity list might imply. This means a receipt can be uploaded
    without an `EventReport` row existing yet, and keeps one model serving
    both the post-event repository (5.3) and reimbursement receipts,
    instead of two near-identical tables.
13. **Drive files are never Drive-shared "anyone with the link."** The spec
    doesn't specify a sharing model; given 9.11's data-minimization concern
    (Spectrum Club attendance data named explicitly), every file is kept
    private to the service account and served only through this app's own
    permission-checked proxy route. This is more restrictive than Drive's
    default link-sharing, and was a deliberate call, not an oversight —
    see `src/lib/driveClient.ts`'s header comment.
14. **The post-event report/memo is lead-only to edit; co-owners can view
    but not edit.** The spec's own rule 5.5.1 ("one club must be designated
    lead — owns the memo") settles this directly rather than leaving it
    ambiguous, so it's listed here for completeness rather than as an open
    judgment call.

None of these are hidden — they're also called out as inline comments at
the point in the code where the decision was made, so if you're reading
`schema.prisma` or a specific route handler instead of this README, you'll
still see the flag.

---

## 5. Architecture reference

- **Framework**: Next.js 16 (App Router), React 19, TypeScript, Tailwind v4.
- **Database**: SQLite for this build (zero-setup local dev — there's no
  Postgres server available in the environment this was built in). The
  schema was written to be Postgres-compatible from day one: no SQLite-only
  types were used (see the `AuditLogEntry.beforeState/afterState` note in
  `schema.prisma` for the one place this mattered). **To move to Postgres**
  (the spec's actual recommendation, Section 10): change
  `datasource db { provider = "sqlite" }` to `provider = "postgresql"` in
  `prisma/schema.prisma`, point `DATABASE_URL` in `.env` at a real Postgres
  instance, delete `prisma/migrations/` and re-run
  `npx prisma migrate dev --name init`. No application code needs to change.
- **ORM**: Prisma 6 (deliberately *not* 7 — Prisma 7 requires driver
  adapters even for SQLite and adds real migration friction for a build
  meant to be picked up quickly; revisit this when moving to Postgres in
  production — Prisma 7's adapter model is fine there too if you'd rather
  upgrade).
- **Business logic layout** (`src/lib/`):
  - `approvalChain.ts` — the ONLY place threshold logic lives.
  - `budgetLedger.ts` — the ONLY place that writes ledger entries or
    computes balances (now per-org-aware — see Section 3 above).
  - `eventParticipants.ts` (Phase 2) — the ONLY place that resolves who's
    actually splitting an event's cost and by how much.
  - `permissions.ts` — the ONLY place role-based access logic lives.
  - `attachmentAccess.ts` (Phase 2) — file-access checks that need a DB
    round trip (event/reimbursement participants), kept separate from
    `permissions.ts` which otherwise only ever operates on an
    already-loaded `Viewer`.
  - `driveClient.ts` (Phase 2) — the ONLY place that talks to Google Drive
    (or its local dev-mode fallback).
  - `exportWorkbook.ts` (Phase 2) — the ONLY place that builds the export
    `.xlsx`, shared by the on-demand route and the scheduled job.
  - `audit.ts` — the ONLY place that writes `AuditLogEntry` rows.
  - `session.ts` / `constants.ts` — auth stand-in (see Section 4.1 above).
    Split into two files because `middleware.ts` runs on the Edge runtime
    and cannot import Prisma; `constants.ts` is the Prisma-free subset
    that's safe for middleware to import.
- **API routes** (`src/app/api/`) do the mutations; pages are server
  components that read directly via Prisma. The one shared, generic
  endpoint (`/api/approval-steps/[stepId]/act`) drives both event and
  reimbursement approval — there's no duplicated chain-walking logic
  between the two workflows.

---

## 6. Recommended next steps, in priority order

1. **Click through the remaining UI paths yourself.** Two Playwright passes
   (Section 3's addendum) already drove the multi-club happy path, the
   co-owner decline → edit → resubmit path, and the reimbursement
   filing + receipt upload UI end to end in a real browser. Not covered:
   the reimbursement form's org-picker in the specific case where one
   person is eligible to file as more than one participant on the same
   event (no seeded demo user holds a role in two clubs on one event to
   exercise this), and the scheduled export (it has no UI to click —
   verified directly over HTTP instead).
2. Confirm the open items in spec Section 9 that are genuinely ISB
   decisions, not engineering ones: annual turnover process (9.2),
   self-approval policy (9.1, currently: allowed + flagged), currency
   (9.10), actual identity provider (7/9.12), hosting platform (9.12,
   which also decides how the scheduled export gets wired up — Section 3),
   and whether cross-campus co-ownership should actually be allowed
   (Section 4, item 10, a Phase-2-specific judgment call).
3. Move the datasource from SQLite to Postgres before any real usage —
   SQLite here was purely for zero-friction local development.
4. Swap the dev-login for real Google Workspace SSO (Section 4.1 above has
   the exact steps), and provide real Google service-account credentials
   for Drive (`.env` documents the three variables and the Shared-Drive
   quota gotcha) — both are the same "needs ISB's IT team" limitation.
5. Set a real `CRON_SECRET` and wire up whichever scheduler fits the
   hosting decision from item 2 (Section 3 above has both options).
6. Phase 3, per the spec's own phasing advice (Section 11) — rejection/
   revision loop and reject-return already shipped in Phase 1, so what's
   left is: delegation/backup approvers (9.8), SLA escalation beyond the
   current soft reminder (9.9), and annual leadership handover tooling
   (9.2), all listed in Section 7 above.
