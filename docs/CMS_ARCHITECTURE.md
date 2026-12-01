# TSA Hub content management

Status (2026-11-30): **the code is deployed and the database script is applied to the live `TSA Portal` project** (migration `add_content_management`, with the owner's approval, without a staging project). One administrator is listed. **Still to do:** load the seed, set up the authenticator by signing in, and check a real publish and picture upload. See section 8.

## 1. How it works

```
Admin dashboard (/admin) ──► Supabase: drafts ──publish──► published ──► web and iOS app
                                     history ◄────────────┘                 │
                                                          saved on the device (offline)
                                                          built into the app (first offline launch)
```

Content is split into **85 documents** with stable keys, such as `ui/dashboard`, `data/help` and `legal/privacy`. Competitions are edited row by row and published into the existing `events` table. There is one list of documents, `src/cms/registry.js`; the dashboard, seed file, checks and delivery all work from it.

| Kind | Keys | What it holds |
|---|---|---|
| Screen text | `ui/*` | Labels, headings, messages and sentences for each screen, including recommender explanations |
| Structured content | `data/*` | Help, calendar, themes, rules, conference, officers, states, programs, links, contacts |
| Legal documents | `legal/privacy`, `legal/terms` | Title, "last updated" line and formatted text |
| Pictures | `media/app` | Replacements for home, leadership, officer and competition pictures |
| Competitions | `competition/<id>` | Drafts and history only; the live copy is the `events` row |

The content **built into the app is the fallback and the template**. A published document must have the same shape as its built-in version. Once a document is published, the database copy is the source of truth; the built-in copy is a snapshot from the day the app was built, used only on a fresh offline install or if a document is withdrawn.

The full field-by-field inventory is in [CMS_CONTENT_INVENTORY.md](CMS_CONTENT_INVENTORY.md).

## 2. Database (`supabase/cms/01_cms_schema.sql`)

| Table | Contents | Public (`anon`) | Signed in, not admin | Administrator |
|---|---|---|---|---|
| `cms_published` | `key`, `version`, `body`, `effective_date`, `published_at` | read | read | read |
| `cms_drafts` | `key`, `body`, `revision`, `updated_at`, `updated_by` | none | no rows | read; write through functions |
| `cms_versions` | every published or withdrawn version, with note and effective date | none | no rows | read only. Nobody using the API can change or delete it |
| `cms_admins` | `user_id` | none | none | none (set in the SQL editor) |

Functions, each of which checks the administrator first: `cms_save_draft`, `cms_discard_draft`, `cms_publish`, `cms_restore`, `cms_withdraw`. `cms_is_admin()` answers only about the caller.

- **Conflicts:** saving and publishing name the draft revision they started from, so two open windows cannot silently overwrite each other.
- **Legal documents:** publishing needs an effective date and the document key typed back. They cannot be withdrawn.
- **Restore** creates a draft. Nothing goes live until you publish.
- Version numbers only go up, so devices notice a republish after a withdrawal.

Storage bucket `cms-media`: public to read by address, 5 MB limit, PNG, JPEG, WebP and GIF only (no SVG). Only the administrator can upload, list or delete. There is no update rule, so a file is never overwritten.

The script adds new objects only. It changes no existing row, no Auth setting and nothing about `public.profiles`. It adds one read rule on `events` so the administrator can see hidden competitions. `supabase/cms/rollback_cms.sql` removes everything it added and **deletes all CMS content and history**; export first.

## 3. Security

- **Students never sign in.** The student app has no sign-in, upload or admin code (tests enforce this). The iOS build leaves the dashboard out entirely.
- **Administrator** = a user listed in `cms_admins` **and** a session that passed a second factor (`aal2`). User metadata counts for nothing. Sign-ups stay off. The four legacy student accounts are not listed, so they can do nothing, and `profiles` stays closed to every public role, including the administrator's session.
- **No privileged key** is used by the dashboard; only the public anon key. All permissions are decided by the database.
- **Content is data, never code.** Formatted text is parsed into a small set of elements (headings, lists, notes, bold, italic, links). HTML is never accepted or produced. Nothing remote is evaluated.
- **Checks** run in the dashboard before saving and again in the app before use (`src/cms/validate.js`): same shape as the built-in content, known fields only, no reserved names, size limits; links must be `https`, `mailto`, `tel` or an in-app path; pictures must come from this project's own library, so content cannot add outside tracking images. An invalid document is ignored and the built-in or last good content stays. The database also refuses script links.
- The dashboard's session is separate from the app and ends when the tab closes. The page is marked `noindex`. Its address is not a secret and is not what protects it.

What protects the content is the administrator account. Use a long unique password, keep the authenticator setup key safe, and turn on two-factor sign-in for your Supabase, Vercel and GitHub accounts: anyone who controls those can change the app.

## 4. Delivery, caching and offline use

1. At launch, content saved on the device is applied before the first screen is drawn.
2. One small request lists published versions. Only changed documents are downloaded and saved (`localStorage`, prefix `tsa-hub-cms-v1:`).
3. Changes are applied at safe moments: at a first launch if they arrive within 4 seconds, otherwise **the next time the app is opened or brought back to the foreground**. A screen in use never changes under you. Applying redraws the screens; unfinished forms and the quiz are kept as drafts.
4. The server is checked at launch, on return (at most once a minute) and when the connection comes back. No realtime subscriptions.
5. Offline or if the tables are missing: the last saved content stays; a fresh install shows the built-in content, which covers every page.
6. Withdrawn documents return to the built-in content.

**Versions of the app:** for `ui/*`, `legal/*`, links and pictures, a field added by a newer app keeps its built-in value, and a field an older app does not know is ignored. For structured lists (`data/*`), a document with a field the app does not know, or missing a required one, is ignored as a whole. So after releasing an app version that changes a data structure, older installs keep their last good copy of that document.

**Pictures:** a file's name includes a fingerprint of its contents, so a changed picture has a new address and is never served stale. They are cached by the system's web cache, not stored for guaranteed offline use. If a replaced home or officer picture cannot load, the built-in one is shown. A replaced competition picture or leadership icon has no such fallback.

Personal calendar items, reminders, saved events, preferences and drafts are stored separately and are not touched.

## 5. Using the dashboard

Open `https://<your-site>/admin` (after setup). Sign in with your password, then the 6-digit code. The first time, you scan a QR code to set up the authenticator app.

1. **Find content:** pick a section, switch to **App pages** to browse by screen, or search (search also looks inside the text).
2. **Edit:** change fields; lists can be added to, reordered and deleted. IDs are fixed. `{0}` and `{1}` mark where the app puts a number or name: keep them. Recommender choices can be reworded and reordered, not added or removed, because the scoring code depends on them.
3. **Long documents** have buttons for headings, lists, bold, italic, notes and links, with a live preview.
4. **Pictures:** under "Replaceable images", or any image field: upload, choose from the library, or remove to return to the built-in one.
5. **Save draft** (nothing changes for anyone), **Preview** (opens the app with your draft, in your browser only; for 30 minutes; not for competitions), **Changes** (what differs from live).
6. **Publish** shows every change again. Legal documents also need an effective date, a review tick and the document key typed.
7. **History:** compare any version, **Restore as draft**, or withdraw to the built-in content.
8. **Competitions list:** edit or add a competition; "Hidden from the app" removes it without deleting. Publishing updates the `events` table; the app picks it up on its next events refresh (at launch, or on return after 15 minutes).

To try the dashboard without a database: `npm run dev`, then open `/admin.html?demo=1`. Demo mode saves nothing and exists only in development.

## 6. Updating content after App Store publication

Edit and publish in the dashboard. No rebuild, redeploy or App Store submission is needed for content changes, **provided the installed app version includes this system**. Check the App Store rules in [APP_STORE_COMPLIANCE.md](APP_STORE_COMPLIANCE.md) before publishing legal changes or anything that changes what the app does or collects.

**Needs a new app version:** new screens or features, layout or styling changes, new kinds of fields or sections, new icons, scoring or search logic, anything native (permissions, plugins, icon, splash screen, app name), and the exceptions below.

## 7. Intentional exceptions (not editable remotely)

| What | Why |
|---|---|
| Division codes (HS, MS) and the eight category names used as filters | Matching keys for competition records and filters. Editing one side would break filtering |
| Weekday and month names, formatted dates and times | Produced by date formatting from stored dates |
| TSA Coach replies and its fallback sentences, including the generated notes shown on an event page when a competition has no written guidance | The Coach is program logic (matching and sentence building). Event guidance text itself is editable |
| Recommender scoring weights, keyword matching and grammar rules | Application logic. Its sentences, choices and event details are editable |
| Search synonyms inside the Resources and Help search code | Search logic. Competition search words are editable |
| Navigation structure, tab destinations, icons, colors, layout, CSS | App design and behaviour |
| App icon, launch screen, app name, iOS permission and notification-permission prompts | Part of the app binary |
| Home screen picture of the Home Screen/App Store listing, screenshots, description | App Store Connect, not the app |
| The "Preview" banner and the admin dashboard's own text | Seen only by the administrator |
| Browser error messages passed through from the system | Come from the device |
| US state names in the state picker | A fixed reference list that state content is matched against |
| Unused files (`competitionInfoLinks.js`, `people.js`, unused lists in `meta.js`) | Nothing shows them |

Coverage is measured, not assumed: `src/cms/__tests__/rendering.test.js` tags every document value, renders the pages and fails on visible text that is neither tagged nor listed there as an exception. It uses a sample of competitions and first-render states, so text that appears only after interaction is covered by the extraction rather than by that test.

## 8. Setup

**Done on `TSA Portal`:** `01_cms_schema.sql`, the administrator row, and permission checks on the live database (anonymous visitors, another account with a second factor, the administrator without one and with one; test writes were rolled back), anonymous REST reads of drafts, history and admins refused, anonymous publish and upload refused, sign-ups off. Structure before the change: `supabase/cms/production_snapshot_before_cms.json` (not a data backup). The security advisor's new warnings are the six administrator functions being callable by signed-in users, which is intended: each checks the administrator itself.

**Remaining:** run `02_seed.sql` in the SQL editor, sign in at `/admin` and set up the authenticator, then check publish, restore and picture upload.

The steps below are the full procedure, for a new or staging project.

1. Create a staging Supabase project and copy the `events` table (structure, rows and its read rule).
2. SQL Editor: run `supabase/cms/01_cms_schema.sql`, then `supabase/cms/02_seed.sql` (regenerate first with `npm run cms:seed` if content changed). The seed never overwrites a document that already has history.
3. Authentication: keep "Allow new users to sign up" **off**. Check that TOTP multi-factor is enabled. Under Users, add your own user with a strong password (this works with sign-ups off).
4. SQL Editor, with your user's id: `insert into public.cms_admins (user_id) values ('<your-user-uuid>');`
5. Point a local build at staging (`.env`), run `npm run dev`, open `/admin.html`, sign in and set up the authenticator.
6. On staging, verify what local tests cannot: sign-in and TOTP, a picture upload (type and size limits are enforced by the Storage service), publish and see it in the app, restore, and that an anonymous REST request cannot read drafts or write anything.
7. Production: export a backup, run the same two scripts, add the administrator, run Supabase's security advisor, repeat the checks.
8. Merge the `cms` branch and deploy. Release an iOS build that includes it.

## 9. Tests and results

| Command | What it checks | Result |
|---|---|---|
| `npm test` | App tests, including documents, rendering of pages with published content, formatting safety, delivery and offline behaviour, update timing, dashboard logic and drawing every document | 6,700 pass |
| `npm run test:db` | The real migration and seed on a throwaway local PostgreSQL 18: permissions for the public, a legacy student account (with and without a second factor, and with forged metadata), and the administrator with and without a second factor; drafts, publish, history, restore, withdraw, legal rules, competitions, media rules, closed `profiles`; all 85 documents equal to the app's content; publish to running app and rollback | 39 pass |
| `npm run build`, `node scripts/buildNative.mjs --no-sync` | Both builds; the demo backend is not in the web build; the iOS build has no dashboard | pass |

**Latest run (2026-11-30):** `npm test` 6,700 of 6,700 in 51 files; `npm run test:db` 39 of 39; both builds pass; `npm audit` reports 0 vulnerabilities. Weakening the migration (removing the second-factor requirement, or not revoking default grants) makes 5 and 9 database tests fail, so they do detect it.

Migration fidelity: before and after moving the content out of the code, 268 renders (every route, every competition page, every quiz step and the main dialogs) were byte-for-byte identical, and the recommender's output for 400 answer sets (2,685 distinct explanations) was identical. That comparison was run during development with a temporary script. The one later intended change is a sentence in the Privacy Policy about saved content.

Checked by hand in a desktop browser (demo mode): editing and publishing a legal document with the confirmation steps, history and restore, rejection of a disguised SVG upload, editing and publishing a competition, and Preview showing a draft that the normal page did not.

**Not verified:** anything against hosted Supabase (Auth, TOTP, Storage service limits, PostgREST), the local test database only imitates Supabase's roles and helpers (`supabase/tests/supabase_stub.sql`); anything on iOS or a real iPhone; the dashboard on a phone beyond its responsive layout.

## 10. Maintenance

- **New content in code:** put it in a data or `src/content/ui` file and register it. Run `npm run cms:seed` and `npm run cms:inventory`. The rendering test fails on untracked text.
- **After deploying app changes that add fields:** open the dashboard; new `ui` fields show their built-in value. The seed adds only brand new documents; it does not update published ones.
- **Keeping the fallback fresh:** the built-in content is not updated by publishing. Before a release, copy important published edits (especially legal documents) back into the source files, so a fresh offline install is not out of date.
- **Backups:** `cms_versions` is history, not a backup. Export the CMS tables and the media bucket from time to time.
- **Size:** documents are limited to about 900 KB. A device saves about 700 KB of content.
