# iOS release readiness

Legend: **Done** = implemented and verified here. **Done, unverified on device** = implemented, builds and unit-tests pass, but it needs a Mac or iPhone to confirm. **Blocked** = waiting on something only the owner can provide. **Manual** = a step you do in Xcode, App Store Connect or by email.

Last updated 2026-11-30.

## Web app (the same code the iOS app bundles)

| Item | Status |
| --- | --- |
| Production build (`npm run build`) | Done |
| Unit and integration tests (6,731, `npm test`; 39 database tests, `npm run test:db`) | Done |
| Crawl of every in-app route (84 pages) for console errors, 404s and broken images | Done, none found |
| Layout overflow check at 375 px and 768 px across 16 routes | Done, none found |
| Accessibility scan (names on buttons, links, inputs, image alt text) across 11 routes | Done; three list pages have no `h1` (Events, Event Search, Resource Search), cosmetic |
| Security audit and remediation: headers, rate limiting and IP handling, fail-closed API, RLS, Supabase lock-down, secrets scan, GitHub alerts | Done and verified on production (see `docs/SECURITY_AUDIT.md`) |
| Dependency audit | Done, 0 known vulnerabilities (`vite` 7, `react-router-dom` 7, `uuid` pinned in the dev-only icon tool) |
| Leftover Project Management text and routes | Done, removed; the old route shows the 404 page |
| Fonts self-hosted (no request to Google Fonts; tightened the CSP to match) | Done |
| Events list cached for offline launches | Done |
| Crash screen instead of a blank page | Done |
| Linting and type checking | Not available: the project has no ESLint config and no TypeScript. Add them later if wanted; nothing was invented to claim a pass. |

## iOS project

| Item | Status |
| --- | --- |
| Capacitor 7 project in `ios/`, app name "TSA Hub", bundle id `com.tsahub.app` (placeholder) | Done, unverified on device |
| App icon (1024 px, opaque) and splash screens generated from the existing icon | Done |
| Launch behavior: splash held until first paint, then fades out | Done, unverified on device |
| Status bar overlay, text color follows light/dark theme | Done, unverified on device |
| Safe areas: tab bar and content padding include bottom inset; notch insets on the sides | Done, unverified on device |
| Keyboard: native resize, focused field scrolled into view | Done, unverified on device |
| External links open in the in-app Safari sheet; `mailto:` handed to Mail | Done, unverified on device |
| Reminders as OS local notifications, permission asked only when a reminder is set | Done, unit-tested with a mocked plugin; unverified on device |
| Notification settings (all, by kind, all-day time), custom timing, competition deadline and project milestone reminders | Done, unit-tested; screens checked in a desktop browser; unverified on device |
| Duplicate prevention, 60-request cap under the iOS limit of 64, rescheduling after edits, deletes, restarts, time-zone changes and moved official dates | Done, unit-tested with a mocked plugin; unverified on device |
| Run the 13 checks under "Needs a physical iPhone" in `docs/NOTIFICATIONS.md` | **Manual** (TestFlight, real iPhone) |
| Calendar export via the share sheet (`.ics`) | Done, unverified on device |
| Deep link handler (`appUrlOpen`) | Done in code. Universal Links additionally need an Associated Domains entitlement and an `apple-app-site-association` file; not set up because nothing links into the app yet. |
| App can reach its API: absolute API base URL in native builds, CORS for `capacitor://localhost` with tests | Done, unit-tested; unverified from a real device |
| Privacy manifest, export-compliance flag, no unused permission strings | Done |
| `ios/` committed with LF line endings, generated folders ignored | Done |
| Codemagic cloud-build config (`codemagic.yaml`): unsigned compile check and signed TestFlight workflows, no secrets in git, shared Xcode scheme | Done on Windows (config parsed and tested); **unverified until the first Codemagic run** |
| Create the Codemagic account, add the app, add the `tsa_hub_web_env` variables, run **iOS compile check** | **Manual** (no Apple account needed) |
| `pod install`, Xcode compile for Simulator and device | **Manual**: happens in the compile check workflow |
| Run on a real iPhone and iPad (via TestFlight) | **Manual** |

## App Store

| Item | Status |
| --- | --- |
| Privacy policy and terms rewritten to match the app and the audit (no Get Involved, no accounts); public URL available | Done, legal review **Blocked** on you |
| Metadata, keywords, review notes, privacy labels drafted (`docs/APP_STORE.md`) | Done |
| Permission from TSA for name, content and officer photos | **Blocked** (highest rejection risk) |
| Get Involved feature removed (code, API, copy, docs). No stored submissions existed | Done |
| Privacy audit (`docs/PRIVACY_AUDIT.md`) | Done |
| Notification requirements reviewed against App Review Guideline 4.5.4 (page dated 2026-10-16); no push entitlement or new permission string (`docs/NOTIFICATIONS.md`) | Done |
| Publish the updated "Calendar" help text in the content editor (published content replaces the bundled text; new screen labels need no publishing) | **Manual** |
| `profiles` table locked to least privilege (2026-11-15); the 4 student records are intact and unreadable from the public API | Done and verified |
| Auth sign-ups are off (verified 2026-11-29). Decide whether to delete the 4 legacy accounts; decide retention for `feedback`; review Auth rate limits (`SECURITY_AUDIT.md` 14.8) | **Blocked** on you |
| Retired Edge Functions deleted, `get-involved` type retired | Done |
| Security audit (`docs/SECURITY_AUDIT.md`): all findings fixed or documented, `npm audit` clean, Dependabot alerts on | Done |
| Native CSP: built, tested on Windows, **off by default** (`NATIVE_CSP=1` turns it on) | Done, unverified on device. **Manual**: run the "Native CSP check" in `docs/IOS_BUILD.md` on the first TestFlight build |
| Native project still syncs after the security changes (`scripts/buildNative.mjs`, 8 plugins found) | Done on Windows. Not compiled: needs macOS |
| Legal review of COPPA exposure (messages and provider logs, audience under 13) | **Blocked** (needs legal input) |
| Decide whether to declare diagnostics for provider IP logs in App Privacy | **Blocked** on you |
| Enroll in the Apple Developer Program | **Blocked** (your account and payment) |
| Register the real Bundle ID, create the App Store Connect app record and API key, add the Codemagic integration | **Manual** (needs enrollment) |
| Run the **iOS TestFlight** Codemagic workflow | **Manual** (needs enrollment) |
| Screenshots (6.9-inch iPhone and 13-inch iPad) | **Manual** (no Simulator on Windows: capture from the TestFlight build on a real iPhone and iPad) |
| TestFlight upload, internal testing, external beta review | **Manual** |
| Delete the 9 production `feedback` rows that begin with "TEST" (7 older, 2 added on 2026-11-15) | **Manual** (production data; deliberately not touched) |
| Submit for App Review | **Manual** |

## Known limitations and risks

- **Guideline 4.2 (minimum functionality).** Apple can reject apps that look like a wrapped website. The app has bundled content, offline use, local notifications and a share-sheet export; show these in screenshots and review notes.
- **Reminder limits.** Website reminders need an open tab. On iPhone, reminders beyond the 60 soonest are added only when the app is opened, and a time-zone change applies only after the app is opened (`docs/NOTIFICATIONS.md`).
- **Local data is per install.** Saved events, the personal calendar and settings live on the device. Deleting the app deletes them, and the website's data does not carry over. An export/import path is a sensible post-launch addition.
- **Events need one online launch.** The first launch with no network and no cache shows the retry screen.
- **Rate limits are per IP.** Many students on one school or carrier network share a limit (8 submissions per 10 minutes). Watch real usage after launch.
- **Anyone can send API requests.** The origin check blocks browsers on other sites, not scripts. Consider Apple App Attest if abuse appears.
- **Supabase advisories left as is.** `pg_net` sits in `public`, and leaked-password protection is off (the app has no password sign-in, so it does not apply). Both are in the security runbook.
- **Test data in Supabase** (see the table above).
