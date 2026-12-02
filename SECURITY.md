# Security

This page explains how TSA Hub is protected, what has already been done in production, and how to run the security steps again if you ever need to. It is written as a runbook, so you can follow it from top to bottom.

For the pre-release audit (2026-11-30), the open release blockers and the manual steps, see `PRE_RELEASE_RISK_AUDIT.md`. The earlier audits are in `docs/SECURITY_AUDIT.md`.

## How it is built

- **The browser** only knows `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The anon key is public by design. Row level security limits it to reading published events.
- **`POST /api/submit-feedback`** on Vercel is the only way to write Feedback and Report Incorrect Information data. It holds `SUPABASE_SERVICE_ROLE_KEY` and `RESEND_API_KEY`, saves the submission and sends the single notification email.
- **Two old Supabase functions**, `ai-feedback` and `feedback-email`, are switched off in production. They now require a JWT and only return an inert 410 response. Their source files were deleted from the current branch so nobody redeploys them by accident, and the old code is still in Git history. They still need to be deleted for good from the Supabase dashboard or CLI.

## What the API checks

Every request to the feedback endpoint goes through these checks.

- The request must come from the site's own host, or from a host listed in `ALLOWED_ORIGINS`.
- The body must be JSON and no larger than 32 KB.
- Fields are validated and control characters are removed.
- Identical resubmissions are ignored.
- Rate limits are shared across all serverless instances through `public.check_rate_limit`. They allow 8 requests per IP every 10 minutes and 120 per hour overall.

In production the API fails closed, which means it refuses to work instead of working unsafely. This applies when `VERCEL_ENV=production`, or when `NODE_ENV=production` outside Vercel.

- If `SUPABASE_SERVICE_ROLE_KEY` is missing, it returns `503` and writes nothing. It never falls back to the anon key.
- If the shared rate limiter is missing, erroring or unreachable, it returns `503` and writes nothing. It never falls back to in-memory limits.

Only development, tests and non-production deployments use the anon key and per-instance memory. `vercel.json` also sets the CSP, HSTS, frame, referrer and permissions headers.

## Where production stands (2026-10-30)

- A full logical backup of `public`, `auth` and `storage` was restored and checked independently before the rollout. The archive is kept outside Git.
- `00_backup.sql` and `01_phase_a.sql` were applied. Service-role-only rate limiting is active and the old `on_feedback_insert` trigger is gone.
- `SUPABASE_SERVICE_ROLE_KEY` is set on Vercel Production only. Live Feedback and Report Incorrect Information submissions worked, and each created one database row and one notification email. The Get Involved form has since been removed.
- The `service_role` role needed an extra `GRANT INSERT ON public.feedback`. After that grant, `02_phase_b.sql` was applied. Now `anon` and `authenticated` cannot insert directly, while `service_role` can. A live Phase B submission was saved successfully. The last check found 83 events (79 active), 18 feedback rows and 4 profiles.
- The deployed `feedback-email` and `ai-feedback` functions were older than the hardened source on GitHub and had `verify_jwt=false`. Both were replaced with inert handlers that return HTTP 410 and have `verify_jwt=true` (`feedback-email` v7 and `ai-feedback` v10). They still show as ACTIVE until they are deleted, so **do not redeploy the old source by mistake**.
- On 2026-10-30 exactly five testing-only feedback submissions were deleted (the four original form tests and the Phase B check). The 13 earlier feedback records were left alone. Both obsolete function files were also removed from `main`.

To finish the cleanup, delete the two functions and then list what is left. Whether to revoke the unused Gemini credentials is a separate decision. Keep the verified backup private.

```bash
supabase functions delete feedback-email --project-ref zpjdybbvtolwwxsfjcny
supabase functions delete ai-feedback --project-ref zpjdybbvtolwwxsfjcny
supabase functions list --project-ref zpjdybbvtolwwxsfjcny
```

## Environment variables

- Add `SUPABASE_SERVICE_ROLE_KEY` to the **Production** environment only, and mark it **Sensitive**. Leave Preview and Development unticked. Preview deployments should never hold unrestricted production credentials. Without the key they simply refuse submissions.
- `RESEND_FROM_EMAIL` and `ALLOWED_ORIGINS` are optional Production variables. `RESEND_FROM_EMAIL` currently uses the `onboarding@resend.dev` default, and `ALLOWED_ORIGINS` adds extra custom domains.
- Never start the service key's name with `VITE_`, never commit it, and never run `vercel env pull` into a file that Git tracks.

## Backups

Take a full backup before any change to production.

`supabase/security/00_backup.sql` is only a snapshot kept inside the database, covering the rows and security settings that the scripts touch. Because it lives in the same database, it is lost along with it, so it is not a real backup. Take a full logical export first.

Find the connection details under Dashboard, Project Settings, Database. Reset the database password there if you do not have it. Keep the password in an environment variable and not in the command itself.

**Option 1 uses the Supabase CLI** and needs Docker Desktop running.

```bash
supabase link --project-ref zpjdybbvtolwwxsfjcny
mkdir -p backup-20261030
supabase db dump --linked -f backup-20261030/roles.sql --role-only
supabase db dump --linked -f backup-20261030/schema.sql
supabase db dump --linked -f backup-20261030/data.sql --data-only --use-copy
```

**Option 2 uses `pg_dump` 17**, which matches the server's Postgres 17.

```bash
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --file=backup-20261030/tsa-hub.dump
```

Keep `backup-20261030/` outside the repo, because it holds feedback submissions with names and emails. Also check the dashboard backups under Database, Backups.

### Check the backup before you continue

1. Make sure the files exist and are not empty. For the CLI dump, `grep -c "^COPY public\." backup-20261030/data.sql` should return at least 3. For the custom dump, `pg_restore --list backup-20261030/tsa-hub.dump` should list `TABLE DATA public events`, `feedback` and `profiles`.
2. Restore into a scratch database that is not production. Run `supabase start` for a local one with Docker, then load `roles.sql`, `schema.sql` and `data.sql` with `psql`. For the custom dump, use `pg_restore --no-owner -d <scratch>`.
3. In the scratch database, confirm the counts match production at the time of the export. The last counts were 83 events (79 with `archived = false`), 13 feedback rows and 4 profiles.

```sql
select (select count(*) from public.events) events,
       (select count(*) from public.events where archived = false) active_events,
       (select count(*) from public.feedback) feedback,
       (select count(*) from public.profiles) profiles;
```

Do not go any further until this check passes.

### Backup status (2026-10-30)

This step is done and verified. `pg_dump` 18.6 (installed with Scoop, no Docker needed) exported `public`, `auth` and `storage` to `C:\Users\illia\tsa-hub-backups\20261030\tsa-portal.dump`. The file is outside the repo, and its SHA-256 is saved in `tsa-portal.dump.sha256`.

The dump was restored twice into a local scratch PostgreSQL at 127.0.0.1 on port 54329, never into production. Row counts, row checksums, columns, indexes, RLS flags, policies, grants, triggers and functions all matched production. The only differences were that PostgreSQL 18 lists NOT NULL rules as constraints, and one `auth.jwt()` permission list came back in a different order. The `auth` data (4 users and 167 refresh tokens) restored correctly, and `storage` has no buckets or files.

A schema dump does not capture everything. If you ever rebuild on a brand new project, set these up separately.

- Database roles and extensions (`pg_net`, `pgcrypto` and `uuid-ossp`, which Supabase provides)
- Auth settings such as providers, SMTP and the JWT secret
- API keys
- Edge Function code and secrets
- Vercel variables

Also run `supabase/security/00_backup.sql` to take the in-database snapshot.

## Deployment runbook

Run SQL with `supabase db query --linked -f <file>`, since the project is already linked, or paste it into the Dashboard SQL editor.

### Step 1. Export and check the backup

Follow the backup steps above. No rollback is needed for this step.

### Step 2. Take the snapshot

Run `00_backup.sql`.

### Step 3. Apply Phase A

Run `supabase/security/01_phase_a.sql`. It runs in one transaction and can safely be run more than once. It adds the shared limiter, drops the duplicate email trigger, locks down `notify_feedback()`, puts limits on feedback rows, removes unused table privileges and merges the RLS policies.

Check the result with this query.

```sql
select to_regclass('public.rate_limits') as limiter_table,
       (select count(*) from pg_trigger where tgname = 'on_feedback_insert') as trigger_left,
       (select count(*) from public.events where archived = false) as active_events,
       has_function_privilege('anon', 'public.check_rate_limit(text,integer,integer)', 'execute') as anon_can_call_limiter;
```

You should see `public.rate_limits`, `0`, `79` and `false`. Public event reads must still work and must leave out archived rows.

```bash
curl -s "$SUPABASE_URL/rest/v1/events?select=id&archived=eq.false" -H "apikey: $ANON_KEY" | python -c "import json,sys; print(len(json.load(sys.stdin)))"
```

You should see `79`. To undo this step, run `rollback_phase_a.sql`.

### Step 4. Add the service role key and redeploy

In Vercel, open tsa-hub, then Settings, then Environment Variables. Add `SUPABASE_SERVICE_ROLE_KEY` with the value from Dashboard, Project Settings, API Keys, service_role. Set the environment to Production only and turn Sensitive on.

Then open Deployments, pick the latest Production deployment and click Redeploy. Variables only apply to new deployments, so this redeploy is required.

Run these three probes to confirm it works. None of them store anything.

```bash
# expect 403
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://tsa-hub.vercel.app/api/submit-feedback -H "Content-Type: application/json" -H "Origin: https://evil.example" -d "{}"

# expect 400 (a 503 means the key or the limiter is missing)
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://tsa-hub.vercel.app/api/submit-feedback -H "Content-Type: application/json" -H "Origin: https://tsa-hub.vercel.app" -d "{}"

# expect 405
curl -s -o /dev/null -w "%{http_code}\n" https://tsa-hub.vercel.app/api/submit-feedback
```

To undo this step, remove the variable and redeploy. The forms then return `503`, which is safe and not insecure. To bring back the old anon behavior instead, redeploy commit `c05ac7d` and run `rollback_phase_b.sql` if Phase B was applied.

### Step 5. Test each form on the live site

Submit one entry for Feedback and one for Report Incorrect Information, using obviously fake text that starts with `TEST`. Each one should give a success message, send exactly one email and add one new `feedback` row. You should also see a row for each key in the result of this query.

```sql
select key, hits from public.rate_limits order by window_start desc limit 10;
```

Submit one of them a second time without changes. It should not create a second row or a second email. Afterwards you can remove the test rows if you like.

```sql
delete from public.feedback where message like 'TEST%';
```

### Step 6. Apply Phase B

Run `02_phase_b.sql`, but only after step 5 has passed. Then confirm that direct anonymous writes are refused. You should get HTTP 401 or 403 with code 42501. Also confirm that a form still works.

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SUPABASE_URL/rest/v1/feedback" -H "apikey: $ANON_KEY" -H "Content-Type: application/json" -d '{"message":"TEST direct insert","type":"feedback"}'
```

Do not run this probe before Phase B, because it would insert a row. To undo this step, run `rollback_phase_b.sql`. It re-opens public inserts, so use it only in an emergency.

### Step 7. Delete the `feedback-email` function for good

The trigger is gone, and the deployed handler was already replaced with an inert one that needs a JWT. Delete it, then list the functions and submit one form to confirm you still get exactly one email.

```bash
supabase functions delete feedback-email --project-ref zpjdybbvtolwwxsfjcny
supabase functions list --project-ref zpjdybbvtolwwxsfjcny
```

Do not restore the old vulnerable function unless you first redesign its authentication and its notification path.

### Step 8. Delete the `ai-feedback` function for good

Before deleting it, open Dashboard, Edge Functions, ai-feedback and look at Invocations and Logs for any past use. Also check your Gemini usage page for spending you cannot explain. The old version was public, and the deployed one is inert and needs a JWT.

```bash
supabase functions delete ai-feedback --project-ref zpjdybbvtolwwxsfjcny
```

Delete the `GEMINI_API_KEY` secret if you no longer use it. If you add an AI feature later, build and review a fresh implementation first. It should have JWT verification on, use the shared limiter, and get its settings from `supabase secrets set ALLOWED_ORIGINS=... GEMINI_API_KEY=... GEMINI_MODEL=<current model>`.

### Step 9. Turn on leaked password protection

In the Supabase Dashboard, open Authentication, then Settings, and enable leaked password protection.

## Rollback reference

| To undo | Run | What it does |
| --- | --- | --- |
| Phase B | `rollback_phase_b.sql` | Re-opens public inserts into `feedback`. It does not depend on Phase A. |
| Phase A | `rollback_phase_a.sql` | Restores the original `events` and `profiles` policies and drops the feedback constraints. It does not depend on Phase B. |
| Everything | Phase B rollback, then Phase A rollback | See the note below. |

`rollback_phase_a.sql` deliberately keeps the rate limiter, the dropped trigger, the hardened `notify_feedback()` and the revoked TRUNCATE, TRIGGER and REFERENCES privileges. This means a rollback never re-opens a hole and never breaks the fail-closed API. Both rollback scripts and Phase A can safely be run more than once. The last resort is restoring the verified export from step 1.

## iOS app notes

The iOS app is a Capacitor shell around the same React build. It lives in `ios/`, and `docs/IOS_BUILD.md` explains how to build it. These are the points that matter for security and reliability.

1. **API base URL.** Native builds are created with `VITE_API_BASE_URL`, which defaults to `https://tsa-hub.vercel.app` and is set by `scripts/buildNative.mjs`. The web build leaves it empty. Any new endpoint call must use the same base URL pattern.
2. **Origins and CORS.** The app's WebView origin is `capacitor://localhost`. `api/_lib/security.js` allows exactly that origin and never `*`, and it only adds CORS headers for it. `api/submit-feedback.js` answers that origin's `OPTIONS` preflight. Every other origin still gets 403 or 405 with no CORS headers, and tests cover this. An origin check is not real authentication, so the rate limits remain the main control. Consider Apple App Attest if abuse appears. Per-IP limits can also throttle many students who share one carrier or school address, so review the 8 per 10 minutes limit once you have real traffic.
3. **Local data.** Preferences and saved events live in `localStorage` under `tsa-hub-state-v1`. The personal calendar is in IndexedDB under `tsa-hub-personal-calendar` and is versioned. The last good events list is in `tsa-hub-events-cache-v1`. A native app has a different origin from the website, so web data does not carry over. Reinstalling deletes it, and iOS can clear WebView storage when it is short on space. Keep all access inside `AppContext`, `eventsService` and `personalCalendarDb`, and never drop the IndexedDB store during an upgrade. An export and import option, or account sync, would be a good follow-up.
4. **Reminders and calendar export.** `notificationService` schedules local notifications through the Capacitor Local Notifications plugin in the app, and falls back to browser notifications on the web. `deviceCalendarService` writes the `.ics` file to the cache and opens the iOS share sheet in the app.
5. **Offline use.** Rules, resources, themes and the calendar are bundled with the app. The events list is cached after every successful load and used when the network fails. A first launch with no network and no cache shows the retry screen. Calendar and deadline changes need an app update, or a remote source with a bundled fallback.
6. **Navigation and links.** `BrowserRouter` works in Capacitor with the index fallback. Links to other sites open in the in-app Safari sheet through `@capacitor/browser`, and `mailto:` links go to Mail. Universal Links would need an Associated Domains entitlement and files under `/.well-known/`. The Vercel rewrite skips any path that contains a dot, so those files would be served as they are. They are not set up because nothing links into the app yet.
7. **Security headers.** The CSP in `vercel.json` only protects the website, because the native build ships its assets locally. Fonts are bundled, so there are no third-party font requests and the CSP no longer allows Google Fonts.
8. **Cloud build secrets.** iOS builds run on Codemagic through `codemagic.yaml`. Codemagic holds the signing certificates, provisioning profiles and App Store Connect API key, and none of them are in Git. The yaml file only contains their names. The Supabase URL and anon key are Codemagic secure variables. The service-role and Resend keys are never given to Codemagic. `.gitignore` blocks signing files, and a test fails if any of them are tracked. Revoke any Apple key that is ever committed.
9. **Privacy manifest.** `ios/App/App/PrivacyInfo.xcprivacy` declares no tracking and lists the optional form data (name, email and message). If data collection ever changes, update this file, the privacy policy and the App Privacy answers together.

## Known remaining risks

- Per-IP limits can be sidestepped by rotating IP addresses. The global and per-email caps limit the damage.
- The origin check stops browsers on other sites, but not scripts that set their own headers.
- `npm audit --omit=dev` reports 0 known vulnerabilities in what ships. The full audit still reports one high severity `tar` advisory, which comes only from `@capacitor/cli` (a build tool that never ships). It will clear when Capacitor updates its `tar` dependency. Run both audits again before each release.
- `pg_net` is installed in `public`. It can be dropped once nothing else uses it.
- The two Edge Functions stay publicly reachable until steps 7 and 8 are done.
- Preview deployments cannot load data or submit forms because they have no variables. This is intentional.
- Legacy account data from an earlier version is still in Supabase, with 4 `auth.users` rows and 4 `public.profiles` rows. The public roles can no longer read it and sign-ups are off (verified 2026-11-29). Whether to delete it is still open. See section 4 of `docs/PRIVACY_AUDIT.md` and section 14 of `docs/SECURITY_AUDIT.md`.
- `feedback` rows are kept until you delete them. The IP hash in `rate_limits` is a plain SHA-256, which is pseudonymous and not anonymous.
