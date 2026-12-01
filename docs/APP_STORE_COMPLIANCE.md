# App Store compliance and release readiness

Reviewed 2026-11-30. **Passing tests and following this document do not guarantee App Store approval or legal compliance.** This is an engineering review, not legal advice.

Source: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/). The page was read through an automated fetch. Only the first part came back as exact text (including 1.3, 2.1, 2.3 and 2.5.2). The notes on sections 4 and 5 below rest on an automated **summary** and on general knowledge, so **read those sections yourself before submitting**.

Legend: **Fixed / in place** (technical, in the code) · **Manual** (your authorization, App Store Connect or legal review) · **Device** (needs a real iPhone or TestFlight).

## Owner decisions in the 2026-11-30 Privacy Policy and Terms

These replace the older statements in this file and in `APP_STORE.md` where they differ.

- **NC TSA support.** The owner confirmed that the North Carolina TSA supports the app. No written record is in the repository. **Manual:** keep written permission to name them, ready for App Review (guidelines 4.1 and 5.2). This support does not cover National TSA's name or materials.
- **Ages 13 and older.** The policy and terms now say the app is for ages 13 and up. The app has no age check and still includes middle school competitions, and some middle school students are under 13. A stated age does not by itself remove children's privacy duties. **Manual:** legal review, and make the age rating answers and store description consistent.
- Neither document was reviewed by a lawyer as part of this work.

## 1. Guidelines

| Guideline | What is in place | Open items |
|---|---|---|
| **2.5.2** self-contained apps, no downloaded code that changes features | Published content is data checked against the shape built into the app. No `eval`, no HTML, no remote scripts, no remote screens, routes limited to in-app paths, scoring and navigation stay in the app. A document cannot add a field or screen the app does not already have. The iOS build excludes the dashboard. | **Manual:** do not use publishing to turn on or describe functions that were not reviewed. In review notes, explain that text, links and pictures are updated from a server. **Device:** native CSP check. |
| **2.1** completeness | Every page has built-in content, so it is complete even offline or if the content server is down. No login for users, so no demo account for them. | **Manual:** keep the backend running during review. Remove test feedback rows. Do not publish placeholder text. The admin dashboard is a website tool, not part of the app; say so if asked. |
| **2.3** accurate metadata, 2.3.1 no hidden features | No hidden features. Content updates cannot add features. | **Manual:** description and screenshots must match the app; use made-up data in screenshots; keep them suitable for all ages (2.3.8). Do not use "For Kids" or "For Children" outside the Kids Category. |
| **2.3.6** age rating | — | **Manual:** answer the age rating questions in App Store Connect honestly. Outside links (TSA, social media, store) are relevant answers. Re-check if content changes the answers: publishing does not update the rating. |
| **4.2** minimum functionality (summary only) | Native app with bundled screens, not a web page wrapper: competition search and filters, Event Recommender, personal calendar and local reminders, saved events, calendar export, offline use. The CMS supplies text and pictures to these features. | **Manual:** mention these in the review notes. **Device:** confirm they work on an iPhone. |
| **4.1 / 5.2.1 / 5.2.2** impersonation and third-party material (summary only) | Settings, Terms and the Privacy Policy state the project is independent and not affiliated with TSA. | **Manual, unresolved and likely the largest risk:** no written permission for the TSA name, logos, officer photos and biographies, state delegation material, competition descriptions, themes and documents has been recorded. Get written authorization, or remove or replace protected material. A disclaimer is not permission. Do not describe the app as official. "TSA" is also used by other organizations. |
| **5.1.1** privacy (summary only) | Privacy Policy in the app (Settings) and at a public web address; feedback is optional and anonymous in form; the forms themselves show no personal information or age warning (removed 2026-11-30 at the owner's request); no tracking or ads. No user accounts in the app. | See section 2. **Manual:** privacy policy URL in App Store Connect; decide on the legacy accounts; set a retention rule for feedback; make sure the contact inbox is read. |
| **5.1.2** data use (summary only) | No sharing beyond the listed service providers; no profiles. | **Manual:** confirm provider terms. |
| **5.1.4** children (summary only) | See section 3. | **Manual:** legal review. |
| **1.3** Kids Category | The app is **not** submitted for the Kids Category. | If you ever choose it: outside links need a parental gate and data to third parties is restricted. The current app does not meet that. Staying out of the category does **not** remove child-privacy obligations. |
| **5.2.5** Apple products (summary only) | — | **Manual:** the summary mentions restrictions on Apple's emoji. The Recommender shows standard emoji characters. Check the exact wording. |

## 2. Privacy: what actually happens (5.1.1)

| Data | Where it goes | Note |
|---|---|---|
| Feedback and report text, type, page path, time | Server, Supabase, email through Resend | Optional. Kept until deleted. May contain whatever a user types |
| IP address and device details | Logs at Vercel and Supabase; hashed IP in the rate limiter | Retention at providers not verified |
| **Content requests (new with the CMS)** | Supabase receives the same technical details when the app asks for content, and when a published picture is downloaded from Supabase storage | No identifier is sent. Covered by the policy's existing description of Supabase |
| Saved content, preferences, calendar, drafts | Device only | Policy updated to include saved app text, and unfinished forms and quiz answers |
| Legacy accounts: 4 users with email, and profiles with name, school, city (possibly minors) | Supabase, with a backup copy in a separate schema | Not readable through the public API. **Manual:** delete or justify keeping them; the policy mentions old test accounts and deletion on request |
| Administrator account | Supabase Auth | Your own email only; not collected from users |

**Fixed in this change:** the policy sentence about content saved on the device. No new user data collection, permission, SDK, analytics or tracking was added.

## 3. Children and COPPA

The audience is middle and high school students, so some users are likely under 13. **Whether COPPA (and similar laws, such as state student-privacy laws) applies, and what it requires, is a legal question that testing cannot answer.** Facts for that review: no accounts, no names or contact fields, no ads, analytics or tracking; free-text feedback can contain personal information and is emailed to the maintainer; IP addresses reach providers; photos, names, schools and emails of student officers are published from TSA material; legacy student records still exist. The feedback forms show no notice about age or personal information (removed 2026-11-30 at the owner's request). The instructions not to include personal information, and that children under 13 should not submit, appear only in the Privacy Policy and Terms. **Manual:** include this in the legal review. Publishing photos or details of students through the CMS needs permission.

## 4. App privacy labels (App Store Connect)

The CMS adds no new type of data collected from users. The answers in [APP_STORE.md](APP_STORE.md) should still be re-checked against section 2, in particular user content (feedback) and whether provider IP logs count as collected under Apple's definition. **Publishing content never updates App Store Connect.** If a future change alters what is collected, update the labels and the policy, and expect to submit a new version.

## 5. What is edited where

| Item | Where |
|---|---|
| In-app text, pictures, links, help, legal documents, competitions, dates | CMS dashboard |
| App name, subtitle, description, keywords, screenshots, previews, category | App Store Connect |
| Age rating answers, privacy labels | App Store Connect |
| Privacy Policy URL, Support URL, marketing URL | App Store Connect (the page they point to is editable in the CMS) |
| Review notes and contact | App Store Connect |
| Icon, launch screen, permissions, native features, version | New app build and submission |

- **Privacy Policy URL:** `https://tsa-hub.vercel.app/privacy`. **Terms:** `https://tsa-hub.vercel.app/terms`. These are stable addresses that show the published version. They need JavaScript, and the first paint shows the built-in or previously saved text before a newer version is applied on the next visit. If App Review or a regulator needs a page that is current on first view without JavaScript, publish a static copy as well.
- **Support URL:** there is no dedicated support page. `/help` exists, but the contact address is in the legal pages. **Manual:** choose a support URL that shows a way to contact you.

## 6. Legal document changes

Publishing a legal document requires an effective date, a review step and typed confirmation. Every version is kept with its date and note. The public page shows the "last updated" line from the document: **change it when you publish.**

Before publishing, ask whether the change is **material**: collecting something new, sharing with someone new, using data for a new purpose, keeping it longer, or changing children's data. If so, it may require notice in the app, consent (including parental consent) **before** the change, new privacy labels, and legal review. The CMS has **no consent or notice-acknowledgement feature**, and the effective date is recorded, not enforced: a published document is shown immediately.

## 7. iOS and Capacitor

| Item | Status |
|---|---|
| Content requests and pictures over HTTPS only; no ATS exceptions | In place, tested statically |
| Native CSP allows pictures only from the app and Supabase; still **off by default** | **Device** |
| Outside links open in the in-app Safari view | In place; **Device** for links inside formatted text |
| Offline: saved content, else built-in content | Tested in a computer environment; **Device** |
| Replaced pictures offline | Home and officer pictures fall back to built-in ones; others may be blank. **Device** |
| Lifecycle: new content applies on return to the app | Tested with simulated events; **Device** |

## 8. Release checklist

**Authorization and legal (manual)**
- [ ] Written permission for TSA names, marks, photos and materials, or replace them
- [ ] Legal review of Privacy Policy and Terms, including children's and student privacy
- [ ] Decision on legacy accounts and their backup; feedback retention rule
- [ ] Permission for any person's photo or details shown in the app

**Backend (manual)**
- [ ] CMS set up and verified on staging, then production (`CMS_ARCHITECTURE.md`, Setup)
- [ ] Administrator uses a strong password and authenticator; two-factor on all service accounts
- [ ] Published content matches the build's built-in content at submission time

**App Store Connect (manual)**
- [ ] Name, description, category, keywords, screenshots with made-up data
- [ ] Age rating answers; not in the Kids Category
- [ ] Privacy labels checked against section 2
- [ ] Privacy Policy URL and a working Support URL
- [ ] Review notes: no user login; content updates from a server change text, links and pictures only; list the interactive features; contact details

**Device (TestFlight)**
- [ ] Checks in `INTERRUPTION_AUDIT.md` section 6 and `IOS_BUILD.md`
- [ ] Publish a text, picture and link change, reopen the app, confirm it appears
- [ ] Airplane Mode on a fresh install and after content was saved
- [ ] Open links from a help article and a legal document
- [ ] Privacy Policy reachable from Settings
