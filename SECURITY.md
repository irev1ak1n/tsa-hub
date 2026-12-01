# TSA Hub security notes and deployment runbook

See `PRE_RELEASE_RISK_AUDIT.md` for the pre-release audit (2026-11-30), the open release blockers and the manual steps. `docs/SECURITY_AUDIT.md` holds the earlier security audits.

## Architecture

- Browser: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only. The anon key is public by design; RLS limits it to reading published events.
- `POST /api/submit-feedback` (Vercel): the only write path for Feedback and Report Incorrect Information. It holds `SUPABASE_SERVICE_ROLE_KEY` and `RESEND_API_KEY` and sends the single notification email.
- Retired Supabase functions `ai-feedback` and `feedback-email` are disabled in production (JWT required, inert 410 handlers). Their obsolete entrypoint source files have been deleted from the current Git branch to prevent accidental redeployment. Historical code remains in Git history. Permanent undeployment via Supabase Dashboard/CLI is still pending.

## What the API enforces

Same-origin check (own host plus `ALLOWED_ORIGINS`), JSON only, 32 KB body cap, field validation, control-character stripping, and de-duplication of identical resubmissions. Rate limits are shared across serverless instances through `public.check_rate_limit`: 8 per IP per 10 minutes and 120 per hour overall.

Production fails closed. When `VERCEL_ENV=production` (or `NODE_ENV=production` outside Vercel):

- no `SUPABASE_SERVICE_ROLE_KEY` -> `503`, nothing written (no anon-key fallback);
- shared limiter missing, erroring or unreachable -> `503`, nothing written (no in-memory fallback).

Only development, tests and non-production deployments use the anon key and per-instance memory. `vercel.json` sets CSP, HSTS, frame, referrer and permissions headers.

## Production security status (2026-10-30)

- Full logical backup of `public`, `auth`, and `storage` was independently restored and verified before rollout; archive stays outside Git.
- `00_backup.sql` and `01_phase_a.sql` were applied; service-role-only rate limiting is active, and the old `on_feedback_insert` trigger is gone.
- `SUPABASE_SERVICE_ROLE_KEY` is configured on Vercel Production only. Live Feedback and Report Incorrect Information submissions succeeded (Get Involved has since been removed), creating one database row per form and one notification email each.
- The `service_role` role needed an additional explicit `GRANT INSERT ON public.feedback`. After applying that grant, `02_phase_b.sql` was applied. `anon` and `authenticated` cannot insert directly; `service_role` can. A live Phase B feedback submission was saved successfully. Last verification: 83 events (79 active), 18 feedback rows, 4 profiles.
- The *deployed* Supabase functions `feedback-email` and `ai-feedback` were older than their hardened GitHub source and had `verify_jwt=false`. Both were replaced in production with inert handlers returning HTTP 410 and `verify_jwt=true` (`feedback-email` v7, `ai-feedback` v10). They remain listed as ACTIVE until permanently deleted by Supabase CLI/dashboard; **do not redeploy the source-tree functions inadvertently**.
- Cleanup update (2026-10-30): deleted exactly five testing-only feedback submissions (the four original form tests and the Phase B verification submission), leaving the 13 prior feedback records untouched. Removed both obsolete Edge Function entrypoint files from `main`. Deployed endpoints remain inert but not yet permanently deleted. To finish, use `supabase functions delete feedback-email --project-ref zpjdybbvtolwwxsfjcny` and `supabase functions delete ai-feedback --project-ref zpjdybbvtolwwxsfjcny`, then list functions; evaluate revoking unused Gemini credentials separately. Keep the verified backup private.

## Environment variables

- Add `SUPABASE_SERVICE_ROLE_KEY` to the **Production** environment only, as a **Sensitive** variable. Do not tick Preview or Development. Preview deployments must never hold unrestricted production credentials; without it they simply refuse submissions.
- Optional Production variables: `RESEND_FROM_EMAIL` (currently the `onboarding@resend.dev` default), `ALLOWED_ORIGINS` (extra custom domains).
- Never prefix the service key with `VITE_`, never commit it, and do not run `vercel env pull` into a tracked file.

## Backup (a gate before any production change)

`supabase/security/00_backup.sql` is only an in-database snapshot of the rows and security settings the scripts touch. It lives in the same database, so it is lost with it. It is not a backup. Take a full logical export first.

Get the connection details from Dashboard > Project Settings > Database (reset the DB password there if you do not have it). Keep the password in an environment variable, not in the command.

Option 1, Supabase CLI (needs Docker Desktop running):

```bash
supabase link --project-ref zpjdybbvtolwwxsfjcny
mkdir -p backup-20261030
supabase db dump --linked -f backup-20261030/roles.sql --role-only
supabase db dump --linked -f backup-20261030/schema.sql
supabase db dump --linked -f backup-20261030/data.sql --data-only --use-copy
```

Option 2, `pg_dump` 17 (matches the server's Postgres 17):

```bash
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --file=backup-20261030/tsa-hub.dump
```

Keep `backup-20261030/` outside the repo (it contains feedback submissions, including names and emails). Also confirm the dashboard backups under Database > Backups.

Verify the export is usable before continuing:

1. Files exist and are non-empty. For the CLI dump, `grep -c "^COPY public\." backup-20261030/data.sql` should be at least 3; for the custom dump, `pg_restore --list backup-20261030/tsa-hub.dump` should list `TABLE DATA public events`, `feedback` and `profiles`.
2. Restore into a scratch database that is not production: `supabase start` (local, Docker), then load `roles.sql`, `schema.sql` and `data.sql` with `psql` (or `pg_restore --no-owner -d <scratch>`).
3. In the scratch database, confirm the counts match production at export time (last seen: 83 events of which 79 have `archived = false`, 13 feedback rows, 4 profiles):

```sql
select (select count(*) from public.events) events,
       (select count(*) from public.events where archived = false) active_events,
       (select count(*) from public.feedback) feedback,
       (select count(*) from public.profiles) profiles;
```

Do not go past this step until the restore check passes.

Status (2026-10-30): done and verified. `pg_dump` 18.6 (installed with Scoop, no Docker) exported `public`, `auth` and `storage` to `C:\Users\illia\tsa-hub-backups\20261030\tsa-portal.dump` (outside the repo; SHA-256 in `tsa-portal.dump.sha256`). It was restored twice into a local scratch PostgreSQL (127.0.0.1:54329, never production). Row counts, row-content checksums, columns, indexes, RLS flags, policies, grants, triggers and functions all match production. The only differences are PostgreSQL 18 listing NOT NULL rules as constraints and a different ordering inside one `auth.jwt()` permission list. A schema dump does not capture, and a brand-new project would need set up separately: database roles and extensions (`pg_net`, `pgcrypto`, `uuid-ossp`, which Supabase provides), Auth settings (providers, SMTP, JWT secret), API keys, Edge Function code and secrets, and Vercel variables. The `auth` data (4 users, 167 refresh tokens) restored; `storage` has no buckets or files.

Also run `supabase/security/00_backup.sql` for the in-database snapshot.

## Deployment runbook

Run SQL with `supabase db query --linked -f <file>` (project is linked) or paste it into the Dashboard SQL editor.

**1. Export and verify** as above. Rollback: none needed.

**2. Snapshot** with `00_backup.sql`.

**3. Phase A SQL** - `supabase/security/01_phase_a.sql` (one transaction, idempotent). Adds the shared limiter, drops the duplicate-email trigger, locks down `notify_feedback()`, bounds feedback rows, removes unused table privileges and consolidates RLS policies. Verify:

```sql
select to_regclass('public.rate_limits') as limiter_table,
       (select count(*) from pg_trigger where tgname = 'on_feedback_insert') as trigger_left,
       (select count(*) from public.events where archived = false) as active_events,
       has_function_privilege('anon', 'public.check_rate_limit(text,integer,integer)', 'execute') as anon_can_call_limiter;
```

Expect `public.rate_limits`, `0`, `79`, `false`. Public event reads must still work and exclude archived rows:

```bash
curl -s "$SUPABASE_URL/rest/v1/events?select=id&archived=eq.false" -H "apikey: $ANON_KEY" | python -c "import json,sys; print(len(json.load(sys.stdin)))"
```

Expect `79`. Rollback: `rollback_phase_a.sql`.

**4. Service-role key and redeploy.** In Vercel > tsa-hub > Settings > Environment Variables, add `SUPABASE_SERVICE_ROLE_KEY` (Dashboard > Project Settings > API Keys > service_role), Environment = Production only, Sensitive on. Then Deployments > latest Production > Redeploy (variables apply only to new deployments). Verify these probes, none of which store anything:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://tsa-hub.vercel.app/api/submit-feedback -H "Content-Type: application/json" -H "Origin: https://evil.example" -d "{}"        # 403
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://tsa-hub.vercel.app/api/submit-feedback -H "Content-Type: application/json" -H "Origin: https://tsa-hub.vercel.app" -d "{}"   # 400 (503 means key or limiter missing)
curl -s -o /dev/null -w "%{http_code}\n" https://tsa-hub.vercel.app/api/submit-feedback    # 405
```

Rollback: remove the variable and redeploy. Forms then return `503` (safe, not insecure); to restore the old anon behavior instead, redeploy commit `c05ac7d` and run `rollback_phase_b.sql` if Phase B was applied.

**5. Test each form on the live site**, one submission each, using obviously fake text (start it with `TEST`): Feedback and Report Incorrect Information. Expect for each: success message, exactly one email, one new `feedback` row, and a row per key in `select key, hits from public.rate_limits order by window_start desc limit 10;`. Submit one a second time unchanged: no second row, no second email. Optionally remove the test rows afterwards: `delete from public.feedback where message like 'TEST%';`.

**6. Phase B SQL** - `02_phase_b.sql`, only after step 5 passes. Verify direct anonymous writes are now refused (expect HTTP 401 or 403 with code 42501) and a form still works:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SUPABASE_URL/rest/v1/feedback" -H "apikey: $ANON_KEY" -H "Content-Type: application/json" -d '{"message":"TEST direct insert","type":"feedback"}'
```

Do not run this probe before Phase B: it would insert a row. Rollback: `rollback_phase_b.sql` (re-opens public inserts; emergency only).

**7. Permanently undeploy `feedback-email`** (the trigger is gone and its deployed handler was replaced with an inert JWT-protected response): `supabase functions delete feedback-email --project-ref zpjdybbvtolwwxsfjcny`. Verify with `supabase functions list --project-ref zpjdybbvtolwwxsfjcny`, and by submitting one form: still exactly one email. Do not restore the vulnerable historic function without redesigning its authentication and notification pathway.

**8. Permanently undeploy `ai-feedback`.** Check Dashboard > Edge Functions > ai-feedback > Invocations/Logs for prior usage, and your Gemini usage page for unexplained spend. The previous version was public; the current deployed handler is inert and JWT-protected. Then `supabase functions delete ai-feedback --project-ref zpjdybbvtolwwxsfjcny`. If you later add an AI feature, first build and review a new implementation with JWT verification on, `supabase secrets set ALLOWED_ORIGINS=... GEMINI_API_KEY=... GEMINI_MODEL=<current model>` and use the shared limiter. Delete the `GEMINI_API_KEY` secret if you stop using it.

**9. Dashboard:** Authentication > Settings > enable leaked-password protection.

## Rollback reference

| Undo | Run | Effect |
| --- | --- | --- |
| Phase B | `rollback_phase_b.sql` | Re-opens public inserts into `feedback`. Independent of Phase A. |
| Phase A | `rollback_phase_a.sql` | Restores original `events`/`profiles` policies, drops feedback constraints. Independent of Phase B. |
| Everything | Phase B rollback, then Phase A rollback | See below. |

`rollback_phase_a.sql` deliberately keeps the rate limiter, the dropped trigger, the hardened `notify_feedback()` and the revoked TRUNCATE/TRIGGER/REFERENCES privileges, so rolling back never re-opens a hole and never breaks the fail-closed API. Both scripts and Phase A are idempotent. Last resort is restoring the verified export from step 1.

## Mobile (Capacitor iOS)

The iOS app is a Capacitor shell around the same React build (`ios/`, see `docs/IOS_BUILD.md`). How the earlier concerns were handled:

1. **API base URL.** Native builds are created with `VITE_API_BASE_URL` (default `https://tsa-hub.vercel.app`, set by `scripts/buildNative.mjs`); the web build leaves it empty. Any new endpoint call must go through the same base-URL pattern.
2. **Origins and CORS.** The app's WebView origin is `capacitor://localhost`. `api/_lib/security.js` allow-lists exactly that origin (never `*`), adds CORS headers only for it, and `api/submit-feedback.js` answers its `OPTIONS` preflight; every other origin still gets 403/405 with no CORS headers (covered by tests). The origin check is not authentication, so rate limits stay the real control; consider Apple App Attest if abuse appears. Per-IP limits can throttle many students behind one carrier or school NAT address, so revisit the 8-per-10-minutes limit with real traffic.
3. **Local data.** Preferences and saved events live in `localStorage` (`tsa-hub-state-v1`), the personal calendar in IndexedDB (`tsa-hub-personal-calendar`, versioned), the last good events list in `tsa-hub-events-cache-v1`. A native app has a different origin from the website, so web data does not carry over, reinstalling deletes it, and iOS can evict WebView storage under pressure. Keep all access inside `AppContext`, `eventsService` and `personalCalendarDb`; an export/import (or account sync) path is a sensible follow-up. Never drop the IndexedDB store on upgrade.
4. **Reminders and calendar export.** `notificationService` schedules OS local notifications through the Capacitor Local Notifications plugin in the app and keeps the browser fallback on the web. `deviceCalendarService` writes the `.ics` to the cache and opens the iOS share sheet in the app.
5. **Offline.** Rules, resources, themes and the calendar are bundled. The events list is cached after every successful load and used when the network fails; a first launch with no network and no cache shows the retry screen. Calendar and deadline data needs an app update or a remote source with a bundled fallback.
6. **Navigation and links.** `BrowserRouter` works in Capacitor with the index fallback. Links to other sites open in the in-app Safari sheet (`@capacitor/browser`); `mailto:` goes to Mail. Universal Links need an Associated Domains entitlement and files under `/.well-known/` (the Vercel rewrite skips any path containing a dot, so those static files are served as-is); not set up because nothing links into the app yet.
7. **Security headers.** The CSP in `vercel.json` protects the website only; the native build ships its assets locally. Fonts are bundled (no third-party font requests), so the CSP no longer allows Google Fonts.
8. **Cloud build secrets.** iOS builds run on Codemagic (`codemagic.yaml`). Signing certificates, provisioning profiles and the App Store Connect API key are held by Codemagic, never in git; the yaml contains only names. The Supabase URL and anon key are Codemagic secure variables, and the service-role and Resend keys are never given to Codemagic. `.gitignore` blocks signing files and a test fails if any are tracked. Revoke any Apple key that is ever committed.
9. **Privacy manifest.** `ios/App/App/PrivacyInfo.xcprivacy` declares no tracking and the optional form data (name, email, message). Update it, the privacy policy and the App Privacy answers together if data collection ever changes.

## Known remaining risks

- Per-IP limits can be sidestepped by rotating IPs; the global and per-email caps bound the damage.
- The origin check stops browsers on other sites, not scripts that set headers themselves.
- `npm audit` reports 0 known vulnerabilities (vite 7, react-router 7). Re-run it before each release.
- `pg_net` is installed in `public`; it can be dropped once nothing else uses it.
- The two Edge Functions remain publicly reachable until steps 7 and 8.
- Preview deployments cannot load data or submit forms (they have no variables); that is intentional.
- Legacy account data (4 `auth.users` and 4 `public.profiles` rows from an earlier version) is still in Supabase. The public roles can no longer read it and sign-ups are off (verified 2026-11-29). Whether to delete it is open: see `docs/PRIVACY_AUDIT.md` section 4 and `docs/SECURITY_AUDIT.md` section 14.
- `feedback` rows are kept indefinitely until you delete them. The IP hash in `rate_limits` is plain SHA-256 (pseudonymous, not anonymous).
