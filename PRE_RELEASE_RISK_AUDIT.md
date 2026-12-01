# TSA Hub pre-release risk audit

Audit date: 2026-11-30. Code reviewed: `main` at `283d66a` plus the audit fixes, merged into `main` at `345e973`.

**This is not a statement that the app is secure, legally compliant, or will pass App Review.** It records what was checked, what was fixed, and what is still open. Sections 1 to 6 are technical findings. Section 7 is legal reading by an engineer, not legal advice. Section 11 lists what was assumed or not verified.

> **This repository is public.** The live state of administrator and service accounts is deliberately not recorded here. It was given to the owner directly.

## 1. Result

- **Not ready to submit.** The open release blockers are in section 2.
- **The website and API fixes are deployed** (owner approved, `345e973`). Checked on production afterwards: the API answers 405, 403, 400 and 204 as expected to probes that store nothing, all 7 security headers are present, the new bundle is served with only the public anon key, and the events page loads with no console errors. Redaction and the new daily limits have not been exercised on production. **The corrected Privacy Policy is not visible yet**: publish it in the content editor (section 10).
- Checks on the fixed code: 6,765 app tests, 39 database permission tests on a local PostgreSQL, web build, iOS web bundle build, and `npm audit` (0 vulnerabilities).

## 2. Open release blockers

| # | Severity | Blocker | Who can close it |
|---|---|---|---|
| B1 | High | No recorded permission for the TSA name, logos, competition material, officer photos, names, schools and biographies. | Owner, TSA, a lawyer |
| B2 | High | Whether COPPA applies, and whether free-text feedback is acceptable if it does, is undecided (section 7). | Owner, a lawyer |
| B3 | High | Two-step sign-in for the content administrator and every service account must be confirmed before the content editor is relied on. | Owner |
| B4 | Critical until verified | The iOS app has never been compiled or run on a device. The launch crash found below is fixed in configuration only. | Owner (Codemagic, iPhone) |

## 3. Findings

Status values: **Fixed** (in code on this branch), **Already Protected**, **Not Applicable**, **Needs Manual Review**.

### 3.1 Found in this audit

| ID | Risk | Severity | Status | Evidence and components | Fix | Verification | Remaining risk |
|---|---|---|---|---|---|---|---|
| N1 | The next iOS build would not launch | Critical | Fixed (configuration) | `codemagic.yaml` used `xcode: latest`. Codemagic's [Xcode 27.2 page](https://docs.codemagic.io/specs-macos/xcode-27-2/) says `latest` selects it. Apple [TN3187](https://developer.apple.com/documentation/technotes/tn3187-migrating-to-the-uikit-scene-based-life-cycle) says apps built with the SDK after iOS 26 do not launch without the UIScene lifecycle. The app uses only `AppDelegate`; Capacitor adds scene support in [8.5](https://capacitorjs.com/docs/updating/8-5) | Pinned to `"26.6"`, which meets Apple's [current upload minimum](https://developer.apple.com/news/upcoming-requirements/) of Xcode 26 | Test fails on `latest` or 27+ while `Info.plist` has no scene manifest | **No cloud or device build has run.** Confirm the string `26.6` is accepted by the first Codemagic build. Capacitor must be upgraded before Apple requires the iOS 27 SDK |
| N2 | Privacy manifest missing a required reason | High (upload rejection) | Fixed | `PrivacyInfo.xcprivacy` had an empty `NSPrivacyAccessedAPITypes`. The `@capacitor/filesystem` README requires `FileTimestamp`, reason `C617.1` | Declared | Static test | Only App Store Connect upload processing confirms it |
| N3 | Contact details typed into feedback were stored and emailed | High (children's privacy) | Fixed, partial by design | `api/submit-feedback.js` saved free text as typed | `api/_lib/redact.js` removes email addresses (except `tsaweb.org`), phone numbers and `@` usernames before hashing, saving and emailing. This also covers the category and correction fields | 20 cases, look-alike domains, hostile input timing, saved row and email body checked | **Names, schools, street addresses, spelled-out contacts and unusual number formats pass through.** A 10-digit number that is not a phone is also removed. Existing rows are unchanged |
| N4 | Privacy Policy overstated privacy | Medium | Fixed and deployed; **policy not yet published** | It called feedback "anonymous" although hosts see IP addresses and text can identify its writer. It said rate-limit records are "usually removed within a few days", but cleanup runs only on 2% of later submissions and rows about two weeks old were present | Reworded. Added the redaction and its limits, the maintainer's email provider, content downloads, and what network addresses are used for | `policies.test.js` now rejects "anonymous" | The **published** CMS copy overrides the built-in one until you publish it |
| N5 | Sustained spam could fill the database or use up the email quota | Medium | Fixed | Only limits: 8 per network per 10 minutes and 120 per hour overall, which allows 2,880 rows of up to 5,000 characters a day | 300 saved messages a day. 50 notification emails a day; later messages are still saved. [Resend's free plan](https://resend.com/docs/knowledge-base/what-is-resend-pricing) is reported as 100 a day | 320 synthetic sends: 300 saved, 50 emailed, 20 refused. In-memory limiter; the live one is the same atomic database function with new keys | An attacker can still use up the day's allowance and block real feedback |
| N6 | A slow email provider made a saved message look failed | Low | Fixed | The Resend request had no time limit. The app gives up at 20 s | 8 s limit | Test | None significant |
| N7 | Published pictures could load from another site (tracking) | Low (needs administrator access) | Fixed | `src/cms/validate.js` checked only values containing `://`. `//host/x`, backslash forms and `https:host/x` passed. The iOS app has no CSP turned on | All those forms need to be library uploads | Six hostile forms refused, valid forms accepted | Links (not pictures) may point to any HTTPS site, so a compromised administrator can publish a phishing link |
| N8 | A damaged saved events list could crash every offline launch | Low | Fixed | `readCachedEvents` returned entries such as `null` unchecked | Unusable entries are dropped | Test, and a corrupted cache in a desktop browser | None significant |
| N9 | No way out of a crash caused by downloaded data | Low (hardening) | Fixed | Saved content is applied at every launch. A fuzz run (all strings null, all strings empty, all lists empty; 82 to 84 of 85 documents accepted) rendered every page with **no crash**, so no real trigger is known | After a second crash in one session, only downloaded content and the events cache are removed and downloads pause. Calendar, saved events, preferences and drafts are untouched | Unit tests. The crash screen itself was not triggered in a browser | The fuzz was a one-off server render. It did not cover interactions such as the Coach or dialogs |
| N10 | Library and font license notices did not ship | Low | Fixed | MIT and OFL require the notice with each copy | `public/third-party-notices.txt`, generated by `npm run licenses`, ships in the web and iOS bundles | Test fails if a shipped package is missing or the file is stale | Not linked from a screen. Native CocoaPods dependencies of plugins are not listed |
| N11 | The public repository republishes third-party and student material | High (same rights question as B1) | Needs Manual Review | The GitHub repository is public. It holds officer photos and biographies, TSA material (`src/assets/img/Awards.pdf` is not used by the app) and about 300 MB of original images in `archive/`. No license file or image provenance is recorded | None: deleting or hiding is your decision. Deleting files does not remove them from history | `gh repo view` | Make the repository private, or confirm the rights |
| N12 | Pushing `main` deploys production | Medium (process) | Needs Manual Review | Vercel creates a production deployment for each `main` commit | Audit work was pushed to a separate branch | Vercel deployment list | Consider protecting `main` and merging through pull requests |
| N13 | Free-plan outage and data-loss risk | Medium | Needs Manual Review | The Supabase organization is on the free plan. Free projects [can be paused after a week without activity](https://supabase.com/pricing). A **fresh install with no saved events shows only the retry screen** for events | None. Bundled content, saved content and the saved events list cover existing installs | Code review | Keep the project active during App Review, export `events` and the CMS tables regularly, and consider bundling an events snapshot. Do not assume automatic backups exist |
| N14 | A first launch downloads all published content | Low | Needs Manual Review | `delivery.js` fetches every published document, even ones identical to the built-in copy (roughly 0.6 MB of text) | None | Code review | At a few thousand new installs a month, watch the egress quota. Seeded documents could be skipped later |

### 3.2 The ten issues from the video

| # | Issue | Severity | Status | Evidence |
|---|---|---|---|---|
| 1 | Privacy Policy | Medium | Fixed in code (N4); publishing needed | Reachable in Settings and at `/privacy`. COPPA notice items are missing (section 7) |
| 2 | Exposed API keys | Critical if present | Already Protected | History of all branches (about 200 commits) searched for JWTs, Supabase, Resend, AWS, GitHub, Google and OpenAI keys, private keys and database passwords: none. Only `.env.example` was ever committed. Live and new bundles hold one JWT, role `anon`. No source maps. Server secrets in Vercel are stored as sensitive or encrypted (names listed, values not read). GitHub secret scanning and push protection on, 0 alerts |
| 3 | Messaging without consent | Low | Not Applicable | No SMS, marketing email, mailing list or push service. The only email goes to the maintainer. Reminders are local notifications requested by the user |
| 4 | Row Level Security | Critical if missing | Already Protected | Live: RLS on all 8 `public` tables. Anonymous reads of `feedback`, `profiles`, `rate_limits`, `cms_drafts`, `cms_versions`, `cms_admins` return 401. Only published events and published content are readable. No views, realtime publications, Edge Functions or triggers. All `SECURITY DEFINER` functions have an empty `search_path`; anonymous users can run none. A simulated administrator **without** a second factor, with forged admin metadata, saw no drafts, history, hidden events or files and had no write rights. One public bucket, `cms-media`, 5 MB, raster images only; anonymous listing returns nothing |
| 5 | Children's data without parental permission | High | Needs Manual Review | Section 7 |
| 6 | Submission rate limits | Medium | Already Protected, extended (N5) | Atomic shared limiter, fails closed in production, client IP not spoofable on Vercel, duplicates saved once |
| 7 | External fonts | Low | Already Protected | Fonts are bundled. In a browser run, the only hosts contacted were the app and its Supabase project |
| 8 | Spending limits | Medium | Needs Manual Review | Section 8 |
| 9 | Biometrics | None | Not Applicable | No biometric, camera, microphone or face code, plugin or `Info.plist` string |
| 10 | AI misinformation | None for AI | Not Applicable | No AI model or AI service. The TSA Coach is rule-based, on the device, with no tools or network calls (tested). Its answers can still be **out of date or wrong**; the Terms tell users to check official sources |

### 3.3 Other attack classes

| Risk | Severity | Status | Evidence |
|---|---|---|---|
| XSS, injection | High | Already Protected | One raw-HTML sink, restricted to a constant icon. CMS text is parsed into React elements. Database calls are parameterized. Web CSP is `script-src 'self'` |
| IDOR, admin bypass, privilege escalation | High | Already Protected in the database | The one API takes no record IDs. CMS writes go through functions that require a listed user **and** a second factor. 39 local permission tests pass. See B3 |
| CSRF, CORS, headers | Medium | Already Protected | No cookies. CORS only for `capacitor://localhost`. Live CSP, HSTS, frame, nosniff, referrer, permissions and COOP headers present |
| SSRF, open redirects | Medium | Not Applicable | The server calls one fixed address. No redirect endpoint. Deep-link paths are sanitized |
| Uploads | Medium | Already Protected | Administrator only, type and size limits on the bucket, no SVG, no overwrite. Hosted upload limits were not exercised |
| Sensitive files on the website | High | Already Protected | `/.env`, `/.git/config`, `/package.json`, SQL and server helper paths return 404 |
| Dependencies | Medium | Already Protected | `npm audit` 0; all packages from the npm registry; shipped licenses are MIT, ISC, 0BSD and OFL. Dependabot alerts: 0 open. **Dependabot security updates are off** |
| Sessions and recovery | High | Needs Manual Review | The student app stores no tokens; the admin session ends with the tab; sign-ups are off (checked live). Sign-in and recovery rate limits are dashboard settings that were not visible |
| Leaked-password protection | Low | Needs Manual Review | Supabase advisor reports it off. It may need a paid plan |
| Legacy student records | Medium | Needs Manual Review | A backup schema from earlier hardening still holds old profile and feedback rows. The public roles have no access to it. The live account tables have changed since earlier reports, so re-check before acting. Nothing was read beyond row counts, and nothing was deleted |
| Optional policy cleanup | Low | Needs Manual Review | `supabase/security/05_drop_profile_write_policies.sql` is still unapplied. Inert, because no write rights are granted |
| `pg_net` in `public` | Low | Needs Manual Review | Unused by the app |
| Native CSP | Low | Needs Manual Review | Built, off until a device check |
| Web CSP allows any `*.supabase.co` | Low | Accepted | Could be narrowed to the project host |
| Duplicate submissions, interrupted sends, offline | Medium | Already Protected | `docs/INTERRUPTION_AUDIT.md`; tests pass |
| Unsafe legal changes through the CMS | Medium | Already Protected, process risk | Effective date and typed confirmation required, history kept. No consent or notice feature |
| Reminders firing incorrectly | Medium | Needs Manual Review (device) | Reworked in `283d66a`. Its tests pass here; this audit did not re-review that code in depth. Limits are in `docs/NOTIFICATIONS.md` |
| Data loss on a new device or reinstall | Medium | Accepted | No accounts, sync or backup. The Privacy Policy and Terms say so |
| Links or reminders to deleted content | Low | Already Protected | Unknown pages show the not-found page; pending reminders are reconciled with saved items |

## 4. Data flows and third parties

| Data | From, to | Purpose | Kept |
|---|---|---|---|
| Preferences, saved events, calendar, reminders and their log, searches, drafts, saved content and events | Stays on the device | App features | Until removed. Form drafts 24 h, quiz 30 days |
| Search and Coach questions | Device only | Answers | Not sent |
| IP address, device and request details | App to Vercel and Supabase | Delivery, security | Provider logs, **retention not verified** |
| Events, published text and pictures | Supabase to app | Content | Cached on device |
| Feedback or report: text (contact details removed after deployment), type, category, page, time | App to Vercel to Supabase (text and type stored) and Resend to the maintainer's inbox | Fix problems | **Indefinite today.** Email copies too |
| Keyed hash of IP and of message text, with counts | Supabase `rate_limits` | Spam control | Over 2 days; longer without traffic |
| Administrator email and authenticator | Supabase Auth | Editing | While the account exists |
| Legacy test-account data and backup | Supabase | None | Until you delete it |

| Provider | Role | Cost exposure |
|---|---|---|
| Vercel | Website and the one API function | Plan not verified |
| Supabase | Database, content, pictures, admin sign-in | Free plan (verified) |
| Resend | Notification email | Plan not verified |
| Maintainer's email host | Receives notifications | None known |
| GitHub | Public source | None known |
| Codemagic | iOS builds, started by hand | Build minutes; plan not verified |
| Apple | Distribution; iOS delivers local notifications | Developer membership fee |

No analytics, advertising, crash reporting, push service, AI service, payment library or tracking SDK was found.

## 5. Reliability summary

Covered by existing or new tests: slow or no network, request timeouts, repeated taps, app suspension, damaged preferences, damaged events cache, invalid published content, unreachable content tables, offline first launch with built-in content. Not covered: real provider outages, real iOS storage eviction, real low-storage behavior, and anything on a device.

## 6. Native iOS testing needed

Nothing was run on macOS or iOS. All iOS results here are static checks or tests with stand-ins.

1. Codemagic **iOS compile check** with Xcode 26.6, then **iOS TestFlight**.
2. On a real iPhone: the app launches (newest iOS available), upload processing reports no privacy-manifest warning.
3. The 13 notification checks in `docs/NOTIFICATIONS.md`.
4. `.ics` share sheet (this uses the Filesystem plugin), external links, keyboard, safe areas, both themes, iPad layout.
5. Airplane Mode on a fresh install and after content was saved; force-quit during a send; background and restore.
6. Publish a text, picture and link change, reopen, confirm it appears.
7. The "Native CSP check" in `docs/IOS_BUILD.md`.

## 7. Children's privacy (legal reading, not legal advice)

**Facts.** The audience is middle and high school students, so some users will be under 13. No accounts, contact fields, ads, analytics or tracking. Two optional free-text forms. IP addresses reach Vercel and Supabase; the app keeps keyed hashes of them. Officer information about named students is published.

**Rule text consulted.** [16 CFR Part 312](https://www.law.cornell.edu/cfr/text/16/part-312) (Cornell copy, including the 2025 amendments; the official eCFR page could not be read) and the [FTC FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions), read only through section J.5.

- Persistent identifiers, including IP addresses, are listed as personal information (312.2).
- 312.5(c)(7) lets an operator collect a persistent identifier **and no other personal information**, only for internal operations such as security, without parental consent. It requires notice under 312.4(d)(3) naming those operations and how misuse is prevented.
- **That exception does not cover a child who types personal information into a message.** Redaction reduces this and does not remove it. The rule's treatment of deleting personal information from children's *public postings* is only an analogy here; no FTC guidance on filtered private feedback was found in the part read.
- If the rule applies: a written retention policy with deletion times, published in the notice, with no indefinite retention (312.10); a written security program with a named coordinator and yearly review (312.8); written assurances from service providers (312.8(c)); and online-notice contents including the operator's name, address, telephone and email (312.4(d)). The current policy gives only an email and has no retention period.
- A "13+" statement, anonymous use, no login, or "ask a parent first" is not verifiable parental consent, and none of them establishes compliance.

**Questions for a lawyer**

1. Is a free, student-built app a "commercial" website or online service, or an operator, under the rule? Do state student or children's privacy laws apply anyway?
2. Is it directed to children, a mixed-audience service, or general audience? A mixed-audience service must determine age neutrally before collecting beyond the limited exceptions.
3. Do the IP handling and hosting logs fit 312.5(c)(7), and is the new policy wording sufficient notice?
4. Is redacted free text acceptable? What about names?
5. What must happen to legacy accounts, backups and existing feedback?
6. What consent is needed to publish student officers' details?

**Recommendation.** If a lawyer cannot clear free text quickly, **remove it before launch** instead of building age or consent screens. Reports could send only a category and page; general feedback would be removed. That ends the main route for children's personal information. The cost is less useful bug reports and no open feedback. Hosting logs and hashed IPs would remain. This was not done, because you restored these forms on purpose.

## 8. Financial and abuse risks

| Risk | Current control | Action |
|---|---|---|
| Feedback flooding | N5 limits; production fails closed | Consider Apple App Attest or a Vercel firewall rule if abused |
| Requests to the API that are refused still run a function | Per-network limit | Firewall settings could not be read; check them. Turn on usage alerts |
| Public anon key used to hammer reads or Auth | RLS limits data, not volume | Watch Supabase usage; set Auth rate limits |
| Supabase quota or pause | Free plan, so no overage bill is expected | Watch billing email. If upgrading, keep the spend cap on |
| Vercel overage | Not verified | Check the plan. On a paid plan set Spend Management with a pause. Hobby is reported to be limited to non-commercial use |
| Resend quota | 50 a day from the app | Check the plan; keep paid overage off |
| AI, SMS, payments | None exist | None |
| Account takeover | RLS and second-factor rules | Two-step sign-in on Supabase, Vercel, GitHub, Resend, Codemagic, Apple and the maintainer inbox |

## 9. App Store risks

Source: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [App privacy details](https://developer.apple.com/app-store/app-privacy-details/). The automated reader returned exact guideline text only through 2.5.8. **Read sections 4 and 5 yourself.**

| Area | Risk | Note |
|---|---|---|
| 5.2 intellectual property, 4.1 impersonation | **High** | B1. A disclaimer is not permission. "TSA" also names another well-known body |
| 5.1.4 children | High | B2. Do not choose the Kids Category. Staying out of it does not remove legal duties |
| 2.1 completeness | Medium until device-tested | B4. Backend must be active during review; remove test data |
| 1.5 support contact | Medium | The guidelines require an easy way to reach you in the app and at the Support URL. Today the address is inside the policy pages. Use a support page that shows it clearly, and monitor the inbox |
| 5.1.1 privacy policy | Medium | Publish N4 first; add the URL in App Store Connect |
| App Privacy answers | Medium | Declare **User Content** (feedback). Apple's optional-disclosure exception requires all its conditions, including the user's name shown in the form, which these forms do not do. Declare IP-derived data according to how it is used and kept; declaring Diagnostics is the cautious choice. `docs/APP_STORE.md` section 4 mentions four old accounts; update it after checking the live state |
| 2.3 metadata and age rating | Medium | Answer the current questionnaire honestly; screenshots from the real build; no suggestion of TSA approval |
| 4.2 minimum functionality | Medium | Show offline use, reminders, calendar, recommender in review notes |
| 2.5.2 remote content | Low | The CMS sends data only, no code or new features. Say so in review notes |
| Permissions | Low | Only notifications, asked in context |

## 10. What you need to do

**Done**
1. The fixes were merged into `main` and deployed.

**Do now**
2. In the content editor, update **Privacy Policy** with the new text from `src/content/legal/privacy.js`, check the date line, and publish. Do not rerun the seed: it never overwrites published content.
3. Send one test report with a made-up email and phone number. Check the saved row and the email show them removed.

**Accounts and data**
4. Confirm two-step sign-in on the content administrator and all service accounts. Use unique passwords.
5. Check Supabase Auth rate limits and attack protection.
6. Choose a retention period, add it to the policy, then review `supabase/security/06_retention.sql` (**not applied; it deletes data**). Clear old email copies on the same schedule.
7. Decide about the legacy records and the backup schema. Export first.
8. Delete test rows in `feedback`.
9. Decide on `05_drop_profile_write_policies.sql`.

**Legal and App Store**
10. Get written TSA permission, or rename and remove protected material. Cover officer photos and details.
11. Get a legal review of section 7.
12. Decide whether the GitHub repository stays public.
13. Add a support page and fill in App Store Connect (section 9).

**Infrastructure**
14. Set usage and billing alerts; check Vercel, Resend and Codemagic plans; review the Vercel firewall.
15. Turn on Dependabot security updates. Schedule exports of `events` and CMS tables.

**iOS**
16. Section 6. Plan the Capacitor 8.5 or later upgrade; it is required before building with Xcode 27.

## 11. Method, limits and assumptions

- **Live checks were read-only:** database catalog and permission queries, row counts and dates, one role simulation inside a read-only transaction, published legal text hashes, the advisor and Edge Function lists, the public Auth settings, a few anonymous requests, response headers and the public JavaScript bundles, GitHub security settings, Vercel project and deployment details and variable **names**. No feedback or profile content was read. No form was submitted. No load or attack traffic was sent. No production data or settings were changed.
- **Not verified:** anything on iOS; hosted TOTP, upload limits and publishing end to end; provider log retention; Vercel, Resend and Codemagic plans; Vercel firewall (access denied); email delivery; Supabase backups.
- **From third-party or secondhand sources:** reports that Apple will require the iOS 27 SDK for uploads around April 2027 (not found on Apple's upload-requirements page); provider quota figures.
- Earlier reports (`docs/SECURITY_AUDIT.md`, `docs/PRIVACY_AUDIT.md`, `docs/CMS_ARCHITECTURE.md`) are dated records. Some live facts in them are out of date, including the content seed, which is now loaded and published. The published Privacy Policy and Terms matched the built-in text when checked.
- Tests: `npm test`, `npm run test:db`, `npm run build`, `node scripts/buildNative.mjs --no-sync`, `npm audit`. New regression tests are in `src/services/__tests__/releaseHardening.test.js`. 13 of them were run against the old code and failed there.
