# Deploying to Vercel

Written for this specific build (Next.js App Router + Prisma + Postgres),
targeting Vercel + Neon Postgres — the combination the codebase is already
set up for (`vercel.json` has the cron config; the schema targets
`postgresql`). Follow these in order; later steps depend on earlier ones.

---

## 0. Before you start — what changed to make this deployable

Four things were fixed as part of preparing this for a real deployment,
worth knowing about before you go further:

1. **The dev-login bypass had no server-side gate.** `SHOW_DEV_LOGIN` only
   ever hid the *button* on the login page — the underlying
   `/api/dev-login` endpoint would authenticate as any user, in any
   environment, with no check at all. Fixed: the route now refuses to run
   (404) unless `NODE_ENV !== "production"` or `ENABLE_DEV_LOGIN=true` is
   explicitly set. **Never set `ENABLE_DEV_LOGIN` on your Vercel project.**
   Vercel sets `NODE_ENV=production` automatically, so as long as you don't
   add that variable, this is safe by default.
2. **The database moved from SQLite to Postgres.** The schema, migrations,
   and both seed scripts were regenerated and verified against a real
   Postgres instance (not just edited and assumed to work) — same 46-check
   test suite, all passing.
3. **`prisma/seed.ts` had a latent bug that only Postgres actually
   enforces.** Its reset sequence deleted `User` rows before `Attachment`
   rows, which SQLite never strictly enforced (and every prior test reset
   used `prisma migrate reset` — full DB recreation — which never
   exercised this code path at all). Postgres's foreign key constraint
   caught it immediately: re-running the seed against a database that
   already had any uploaded attachment would fail outright. Fixed and
   verified by running the seed twice in a row against live data. If
   you're only ever running `prisma/seed-production.ts` (recommended for
   real deployments — see step 7), this specific bug never applied to you
   anyway, since that script never deletes anything.
4. **The schema now expects two connection strings, not one** —
   `DATABASE_URL` (pooled) and `DIRECT_URL` (unpooled), matching Neon's
   own recommended setup for serverless deployments. See step 2 and the
   environment variable table below. Skipping `DIRECT_URL` isn't a "works
   but suboptimal" shortcut — Prisma refuses to start at all without it,
   since the schema declares it as required.

---

## 1. Push the code to GitHub

If you've never used git or GitHub before, this section is for you — every
step, in order, with nothing assumed. If you've done this before, skip to
1.5.

### 1.1 Install what you need on your own computer

Open a terminal (Mac: **Terminal** app; Windows: **PowerShell** or **Git
Bash**, installed alongside Git below) and check what you already have:

```bash
node --version
git --version
```

- If `node --version` fails or shows below `20.9.0`: install from
  [nodejs.org](https://nodejs.org) — download the **LTS** version, run the
  installer, accept the defaults.
- If `git --version` fails: install from
  [git-scm.com/downloads](https://git-scm.com/downloads) — same, accept
  the defaults. On Windows this also installs **Git Bash**, a terminal
  that behaves like a Mac/Linux one — use it for every command in this
  guide if you're on Windows, rather than Command Prompt.

### 1.2 Create a GitHub account

Go to [github.com/signup](https://github.com/signup), enter an email,
password, and username, verify the email. Free tier is all you need —
this project is small.

### 1.3 Set up authentication (one-time)

GitHub stopped accepting plain passwords for pushing code back in 2021 —
you need one of these instead. **GitHub CLI is the easiest for a first
timer** because it logs you in through your browser, no copying tokens
around:

1. Install GitHub CLI: [cli.github.com](https://cli.github.com) → download
   for your OS → run the installer.
2. In your terminal: `gh auth login`
3. Answer the prompts: `GitHub.com` → `HTTPS` → `Y` (authenticate Git with
   your GitHub credentials) → `Login with a web browser`. It gives you a
   one-time code and opens your browser — paste the code, click Authorize.
4. Back in the terminal you should see "Logged in as `<your-username>`".

*(Alternative if you'd rather not install another tool: GitHub → your
profile photo → Settings → Developer settings → Personal access tokens →
Fine-grained tokens → Generate new token, give it access to the one repo
you're about to create, and when `git push` later asks for a password,
paste the token instead. GitHub CLI is less fiddly, so it's the
recommended path above.)*

### 1.4 Create a new, empty repository on GitHub

1. Go to [github.com/new](https://github.com/new).
2. **Repository name**: anything, e.g. `isb-portal`.
3. **Visibility**: pick **Private** — this handles real student/financial
   data, no reason for it to be public.
4. Leave every checkbox under "Initialize this repository" **unchecked** —
   no README, no `.gitignore`, no license. The project already has all of
   those; checking any of these boxes creates files that conflict with
   what you're about to push.
5. Click **Create repository**. You'll land on a page with setup
   instructions and a URL like
   `https://github.com/<your-username>/isb-portal.git` — copy that URL,
   you need it in a moment.

### 1.5 Get the project onto your computer and push it

1. Download the `isb-portal-deploy-ready.zip` file from this conversation
   (if you haven't already) and unzip it somewhere you'll remember —
   Desktop or Documents is fine.
2. In your terminal:

   ```bash
   cd path/to/wherever/you/unzipped/it/isb-portal
   ```

   (Drag the unzipped `isb-portal` folder into the terminal window after
   typing `cd ` with a trailing space — most terminals will fill in the
   correct path for you.)
3. The project already has git initialized with everything committed —
   confirm that:

   ```bash
   git log --oneline
   ```

   You should see one or more commit lines. If instead you get an error
   like "not a git repository," something went wrong in transit — re-download
   the zip.
4. Point it at the GitHub repository you just created and push:

   ```bash
   git remote add origin https://github.com/<your-username>/isb-portal.git
   git branch -M main
   git push -u origin main
   ```

   (Use the actual URL from step 1.4, not the placeholder above.) If
   you set up GitHub CLI in 1.3, this should just work with no further
   prompts. If it does ask you to log in again, follow the same
   browser-based flow.
5. Refresh the GitHub repository page in your browser — you should see
   every file (README.md, DEPLOYMENT.md, src/, prisma/, etc.). That
   confirms the push worked.

From here on, every future change you make — including running the
production seed script in step 7 below — happens from this same folder on
your computer, using this same terminal.

---

## 2. Create the production database (Neon Postgres)

Neon's free tier is the recommended default — matches the project's "lean,
free-tier unless a paid tier becomes genuinely necessary" mandate, and
Vercel has a first-party Neon integration.

1. Go to [neon.tech](https://neon.tech) → sign up / sign in → **New Project**.
2. Name it (e.g. `isb-portal`), pick a region close to your users, Postgres
   version 16+ is fine.
3. Once created, Neon's connection details panel shows **two** connection
   strings — copy **both**, you'll need both in the next step:
   - **Pooled connection** (hostname contains `-pooler`) — this is
     `DATABASE_URL`, what the running app uses.
   - **Direct connection** (no `-pooler`) — this is `DIRECT_URL`, used only
     for running migrations.

   This distinction matters: Vercel serverless functions open a fresh
   database connection on every invocation, which can exhaust Postgres's
   direct connection limit under real concurrent load (e.g. everyone
   checking approval status at the start of a semester) — the pooled
   connection (via Neon's built-in PgBouncer) is what keeps that safe.
   Migrations go through the direct connection instead, since PgBouncer's
   transaction-pooling mode doesn't support everything `prisma migrate`
   sometimes needs. The schema (`prisma/schema.prisma`) already has both
   `url` and `directUrl` wired up — you just need to set both env vars.

*(Vercel Postgres — also Neon under the hood, provisioned directly from
the Vercel dashboard — works identically and gives you the same two
connection strings.)*

---

## 3. Create the Vercel project

1. [vercel.com/new](https://vercel.com/new) → **Import Git Repository** →
   pick the repo you just pushed.
2. Framework preset should auto-detect as **Next.js**. Leave build/output
   settings on their defaults — `package.json`'s `build` script already
   runs `prisma generate && next build`.
3. **Don't deploy yet** — go to the Environment Variables section first
   (next step). If you already clicked Deploy, that's fine, it'll just fail
   without `DATABASE_URL`; add the variables and redeploy.

---

## 4. Environment variables

Set these in **Vercel → Project → Settings → Environment Variables**.
Apply each to at least the **Production** environment (add to Preview too
if you want preview deployments to work against the same or a separate DB).

| Variable | Required? | Value |
|---|---|---|
| `DATABASE_URL` | **Required** | The **pooled** Neon connection string (hostname contains `-pooler`) from step 2. |
| `DIRECT_URL` | **Required** | The **direct** Neon connection string (no `-pooler`) from step 2. Prisma errors at startup if this isn't set at all — it does not silently fall back to `DATABASE_URL`. |
| `RESEND_API_KEY` | **Required** for real OTP email | Your Resend API key (resend.com → API Keys). Without this, the app falls back to dev-mode: OTP codes get echoed back in the API response instead of emailed — fine for local testing, a real vulnerability in production. |
| `MAIL_FROM` | Recommended | e.g. `ISB Club Budgets <noreply@yourdomain.com>` — needs a sender domain verified in Resend. |
| `OTP_DEBUG_ECHO` | Recommended | Set to `false` explicitly, as a second safety net on top of setting `RESEND_API_KEY`. |
| `ALLOWED_EMAIL_DOMAINS` | Recommended | e.g. `isb.edu` — restricts who can even request an OTP. |
| `OTP_PEPPER` | Recommended | Any random string (`openssl rand -hex 32`). Lets you invalidate every outstanding OTP at once by rotating it later. |
| `CRON_SECRET` | **Required** for the scheduled export | Any random string, e.g. `openssl rand -hex 32`. Vercel automatically sends this as a `Bearer` token on every cron invocation once it's set — nothing else to configure; `vercel.json` already points at `/api/cron/monthly-export` on a monthly schedule. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Optional | From your GCP service account JSON key's `client_email`. Without this + the next two, file uploads fall back to a local-disk stand-in that **does not persist** on Vercel's ephemeral filesystem between deploys — set these three before relying on file uploads in production. |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Optional | The same key file's `private_key` field, including the `\n` sequences literally as `\n` (Vercel's env var editor handles multi-line values fine — paste it as-is from the JSON). |
| `GOOGLE_DRIVE_PARENT_FOLDER_ID` | Optional | The folder ID of a **Shared Drive** folder your service account has Content Manager access to. Read `src/lib/driveClient.ts`'s header comment — a bare service account has no personal storage quota, this must be a Shared Drive folder, which is a Google Workspace admin action on ISB's end. |
| `ENABLE_DEV_LOGIN` | **Do not set** | Leave unset. Setting this to `true` on a real deployment re-opens the auth bypass described in Section 0. |
| `NODE_ENV` | Don't set manually | Vercel sets this automatically. |

Since you said real credentials are ready: get the Resend API key from your
Resend dashboard and the three `GOOGLE_SERVICE_ACCOUNT_*` values from your
GCP service account's downloaded JSON key file, and paste each value
directly into Vercel's environment variable fields — not into this chat or
any file that gets committed to git.

---

## 5. First deploy

With `DATABASE_URL` and `DIRECT_URL` both set, trigger a deploy (push to
`main`, or click Deploy in the Vercel dashboard if you stopped at step 3).
Watch the build logs — `prisma generate` runs first, then `next build`.
This creates the app but **the database is still empty** — no tables exist
yet.

---

## 6. Run migrations against production

From your own machine (not Vercel — this is a one-off command, not part of
the app's runtime):

```bash
cd isb-portal
npm install
DATABASE_URL="<paste the pooled Neon connection string>" \
DIRECT_URL="<paste the DIRECT (non-pooled) Neon connection string>" \
  npx prisma migrate deploy
```

`migrate deploy` (not `migrate dev`) is the production-safe command — it
applies the existing migration files without trying to generate new ones
or prompt for anything. It uses `DIRECT_URL` under the hood (see
`prisma/schema.prisma`), since Neon's pooled connection doesn't support
everything migrations need — but Prisma still requires `DATABASE_URL` to
be set too, so pass both.

---

## 7. Seed the production database — once

**Do not run `prisma/seed.ts`** against production — it unconditionally
deletes every row in every table and creates fake demo users with fake
`@isb.edu` addresses. That's a dev/demo convenience, not something to point
at real data.

Use the dedicated production seed instead, which creates the org structure
(both campuses, all 60 student bodies, ASA/CAPD, the approval-chain config)
and exactly **one** real user — a Super Admin, from env vars you provide —
with zero fake data and zero placeholder budgets:

```bash
SUPER_ADMIN_EMAIL="you@isb.edu" \
SUPER_ADMIN_NAME="Your Name" \
DATABASE_URL="<paste the pooled Neon connection string>" \
DIRECT_URL="<paste the direct Neon connection string>" \
npx tsx prisma/seed-production.ts
```

It refuses to run a second time against a database that already has data
in it (checks for an existing `Campus` row and aborts) — this is meant to
run exactly once, right after the first deploy.

---

## 8. Verify, then onboard real users

1. Visit your Vercel deployment URL → `/login` → enter the Super Admin
   email from step 7 → confirm you receive a real email with a code (this
   is the moment that proves `RESEND_API_KEY` actually works).
2. Sign in, go to `/admin/users` → use the bulk Excel import (already
   built — see the template download button on that page) to onboard the
   real roster with real ISB email addresses and real role assignments.
   This is also where you'd add the FGC/ASA/CAPD members for each campus.
3. Go to `/admin/budgets` → every club currently shows an opening
   allotment of ₹0 (deliberately, not a placeholder number) — FGC sets the
   real opening allotments here.
4. If some clubs genuinely don't run on both campuses, deactivate those
   organisations (the seed creates the maximal case — every club on both
   campuses — per spec Section 2.6).

---

## 9. Confirm the scheduled export is actually wired up

`vercel.json` schedules `/api/cron/monthly-export` for 2am UTC on the 1st
of each month. To confirm it's live without waiting a month:

```bash
curl -H "Authorization: Bearer <your CRON_SECRET>" \
  https://<your-app>.vercel.app/api/cron/monthly-export
```

A `200` with a JSON body confirms it works end to end. Check `/reports`
in-app afterward — the "Export history" panel should show the new row.
(Vercel's cron dashboard, under Project → Cron Jobs, also shows scheduled
run history once the monthly schedule has actually fired at least once.)

---

## 10. Post-deploy checklist

- [ ] `/login` shows only the real OTP form — no "Dev quick sign-in" panel
- [ ] A test OTP request actually arrives by email
- [ ] Super Admin can sign in and reach `/admin/users`
- [ ] Real roster imported with real ISB emails
- [ ] Real opening budgets set per club
- [ ] `curl` test of `/api/cron/monthly-export` (step 9) returns 200
- [ ] A test event → approval → reimbursement → close cycle works end to
      end with real accounts (not dev-login, since it's now disabled)
- [ ] If Google Drive credentials are set: upload a file on a real event
      and confirm it shows up in the configured Shared Drive folder, not
      just the local-disk fallback

---

## Notes on things that stay manual for now

- **Custom domain**: Vercel → Project → Settings → Domains, standard DNS
  setup, not specific to this app.
- **Database backups**: the monthly Excel export is a reporting
  convenience, explicitly not disaster recovery (spec 9.10) — set up
  Neon's own point-in-time recovery / backup settings separately.
- **Google Workspace SSO**: still the dev-login-replacement item flagged
  in the main README (Section 4, item 1) — OTP-over-email is what's live
  today, real SSO is a separate, larger change if ISB wants it later.
