# Interruption and lifecycle audit

Audit date: 2026-11-30. Scope: the web app and the Capacitor iOS shell as they exist in the repository. **Nothing was run on an iPhone, a simulator or Xcode.** "Fixed" and "Already Protected" below mean the app code was checked on a computer. Rows marked **Needs Device Testing** depend on iOS behaviour that cannot be reproduced here.

## 1. The 13 scenarios

| # | Scenario | Status | Summary |
|---|---|---|---|
| 1 | Incoming calls | **Fixed**, Needs Device Testing | A drag interrupted by the system used to commit a half-finished move. Forms and quiz progress are now written down as you type. |
| 2 | Battery depletion | **Fixed** | A calendar save was reported before it was committed. Unfinished work was held only in memory. |
| 3 | Switching apps | **Fixed** | Returning could wipe edits in the calendar editor and close a delete confirmation after a re-read. |
| 4 | Leaving for a verification code | **Not Applicable** | The app has no sign-in, codes or verification step. Form drafts are kept anyway (scenario 3). |
| 5 | Screen locking | **Fixed**, Needs Device Testing | Same lifecycle handling as app switching. No media. |
| 6 | Low Power Mode | **Already Protected**, Needs Device Testing | Nothing depends on animation timing for data. Slower frames only make animations and scroll restore slower. No code change specific to this mode. |
| 7 | Alarm interruptions | **Already Protected**, Needs Device Testing | No media or long-running operation to corrupt. Covered by the handling for scenarios 1 and 3. |
| 8 | Control Center | **Already Protected**, Needs Device Testing | The app does nothing destructive when it becomes inactive. Repeated inactive and active events are delivered once. |
| 9 | Notification banners | **Needs Device Testing** | Banners are drawn by iOS over the app and dismiss themselves. Safe area spacing exists in `native.css` but can only be judged on a device. |
| 10 | Audio interruptions | **Not Applicable** | No audio, video, media session or autoplay anywhere in the app. |
| 11 | iOS background termination | **Fixed**, Needs Device Testing | See issues I1 to I8. |
| 12 | Returning after several days | **Fixed** | "Today" stayed on the old date, the event list was never refreshed, and reminders were not repaired. |
| 13 | Interrupted network requests | **Fixed** | A send with no answer stayed on "Sending…" forever, and a server save that threw could make a retry report success while storing nothing. |

## 2. Issues found and fixed

| ID | Issue and root cause | Fix |
|---|---|---|
| I1 | `putPersonalItem` and `deletePersonalItem` resolved when the request succeeded, not when the transaction committed. An abort or kill after that lost the change although the app showed it as saved. | They resolve on `transaction.oncomplete` and reject on abort. |
| I2 | The database connection, including a failed open, was cached forever. If the connection dropped (a known WebKit behaviour after backgrounding), later calendar operations failed until restart. | A dead or failed connection is discarded and the operation is retried once. |
| I3 | The calendar editor refilled itself whenever its `editing` object changed identity. On the Calendar page that object was new on every render, so any re-render could wipe typed changes. | It fills only on open or when switching items. |
| I4 | Two taps on Save, or two taps on "Remind me", could create two items. A failed save gave no message inside the editor. | New items get their id when the form opens, official reminders use one id per event, Save is guarded, and errors show in the form. |
| I5 | The calendar editor, Feedback, Report and Event Recommender kept work only in memory, so closing the app lost it. | Drafts are saved on the device on every change (section 3). |
| I6 | The Recommender treated `pointercancel` like a finished drag. | The unfinished move is dropped, also when the app goes to the background. |
| I7 | Web reminders more than about 24.8 days ahead fired immediately (`setTimeout` overflow). A suspended tab could also show a reminder long after its time. | Long waits are split. Reminders more than 5 minutes late are not shown. |
| I8 | Reminders were re-armed only when a calendar view loaded. Permission turned on in iOS Settings, or a termination between saving and scheduling or between deleting and cancelling, left them wrong. Completed reminders still fired. | At startup and on every return, notifications are matched to the saved calendar, including cancelling ones whose item is gone. Nothing is cancelled if the calendar cannot be read. Completed items get no notification. |
| I9 | "Today" was read once. After days in the background the calendar highlighted an old date. | It updates on return and at midnight. A date you browsed to is left alone. |
| I10 | Events were fetched only at launch, and a reply arriving after the 20 second fallback did not reliably redraw the screen. | A quiet refresh runs on return (if older than 15 minutes or not fresh) and when the connection comes back. Failures and empty replies change nothing. |
| I11 | A feedback request had no timeout. Repeated taps could start parallel requests. | 20 second timeout, and identical sends in progress share one request. |
| I12 | In the API, if the insert threw, the duplicate marker stayed. A retry within 10 minutes returned success and stored nothing. | The marker is released on a thrown insert too. **Server change: live only after deployment.** |
| I13 | Damaged saved data (for example `myEvents` not being a list) could crash every launch, and non-list recent searches could crash a search page. | Each saved field is checked on its own. |
| I14 | In a browser, an older open tab could overwrite newer saved events and preferences. | Tabs adopt each other's saved state. |
| I15 | The splash screen only hides when code tells it to, so an error in native setup could leave it up. | It is hidden even if a setup step throws. |
| I16 | The "add event" Quick Action stayed in browser history, so Back or a reload could reopen the editor. | The request is used once. |

## 3. What persists and what resets

| Data | Behaviour | Where |
|---|---|---|
| Personal calendar items and reminder settings | Kept until you delete them | IndexedDB |
| Saved events, state, theme, Quick Actions | Kept | `localStorage` |
| Recent searches, calendar view, cached event list | Kept | `localStorage` |
| Event Recommender answers and position | Kept 30 days. Cleared by Restart quiz or by Cancel on the first step | `localStorage` |
| Unfinished calendar form, feedback, report | Kept 24 hours. Cleared on a successful send or save, or by **Cancel**. The X and tapping outside keep it | `localStorage` |
| Current screen, search box text, filters, scroll position | Kept for Back and Forward while the app is running. **Reset on a fresh launch** (intentional) | Memory |
| Open dialogs | Not reopened after a termination. Reopening the same form restores its draft | Memory |
| Open accordion on Resources | This session only (intentional) | `sessionStorage` |
| Coach conversation | Resets (intentional) | Memory |

Planning timelines and checklists: **Not Applicable**. The app has none. Startup deliberately removes leftover checklist and task data from an older version.

Privacy: drafts never leave the device unless you press Send. No accounts, sync, analytics, permissions or new collection were added. The Privacy Policy now says that unfinished forms and quiz answers are kept on the device. The change from no stored drafts to stored drafts is worth a look in your next legal review, since a feedback draft can contain whatever a student typed.

## 4. Tests

`npx vitest run`: 6,549 tests in 47 files pass (37 new). `npm run build` passes.

| File | Covers |
|---|---|
| `src/services/__tests__/interruptions.test.js` | Background and foreground, interrupted and aborted saves, lost connection, termination and restart, restoring state and quiz, expiry after long absences, offline to online, reconnection, midnight, long and late web reminders, timeouts and repeated sends |
| `src/native/__tests__/lifecycle.native.test.js` | Capacitor `appStateChange` wiring, splash screen, and native reminder repair with mocked plugins |
| `submitFeedback.api.test.js` (added case) | Retry after a save that threw |

Calendar storage tests use a small fake (`fakeIndexedDb.js`), not a real browser database. Eleven of the new tests were run against the original storage, reminder, sending and server code and failed there. The screen changes have no component tests (the project has no DOM test environment). They were checked by hand in a desktop browser at phone size:

- Switching the page hidden and visible kept a half-filled calendar form.
- After a reload the calendar form came back. Tapping Save twice stored one item.
- Unsent feedback survived a reload, and Cancel removed it.
- The Recommender returned to the same step with the same choice after a reload.
- No console errors.

Not exercised in the browser: the Report form draft, an interrupted drag, the day changing, and the on-return event refresh (the last two are covered only at the logic level).

Low Power Mode and media interruptions have no automated test: the app has no media, and Low Power Mode cannot be simulated here.

## 5. Remaining limitations

- A terminated app does not reopen the dialog you were in. Open the same form again to get the draft.
- A calendar draft returns only to the same form (same item, or same type and date for a new one). Starting a different calendar form and typing replaces it.
- The server treats identical messages as one for 10 minutes. If a reply is lost and you retry after that, a second copy is stored.
- If the server is cut off between claiming the duplicate marker and saving, a retry within 10 minutes reports success without saving. This needs the hosting platform to stop the function mid-request and was not fixed.
- Official TSA dates are bundled with the app. A refresh updates the event list only. New dates need a web deployment or an app update.
- Web reminders only work while the tab is open. Safari may delete website storage after about seven days without a visit. The installed iOS app is not subject to that rule, but iOS storage behaviour was not tested.
- iOS keeps at most 64 pending local notifications per app. Since 2026-11-30 only the 60 soonest are scheduled; later ones are added when the app is opened (`docs/NOTIFICATIONS.md`).

## 6. TestFlight checklist (not yet performed)

Use a real iPhone. Record the iOS version and device.

1. **Termination:** add a calendar item. Swipe the app away and reopen. The item, saved events, state and theme are there.
2. **Draft recovery:** type half a calendar item, half a feedback message and answer three quiz steps. Swipe the app away. Reopen each: the text and step return.
3. **Memory pressure:** with a form half filled, open the camera and several large apps, then return.
4. **Phone call:** take a call while editing a calendar item, and while dragging a quiz ranking. No crash, no lost text, ranking not half moved.
5. **Lock screen:** lock for 1 minute and for 30 minutes with a form open.
6. **App switcher, Control Center, Notification Center:** open and close each on every tab.
7. **Banners:** receive a banner while using the top navigation, a dialog's close button and the Save button.
8. **Alarm and timer:** let one ring while a form is open.
9. **Low Power Mode:** turn it on. Check navigation, the quiz drag, scrolling back to a list, and dialogs.
10. **Reminders:** set one 2 minutes ahead, close the app, confirm it arrives. Delete another and confirm it does not. Mark one complete and confirm it does not. Deny notifications, save a reminder, enable them in Settings, return, and confirm it arrives.
11. **Overnight:** leave the app in the background overnight. "Today" is correct on Home and Calendar.
12. **Offline:** launch in Airplane Mode after a normal launch (events appear). Send feedback offline (error, text kept), reconnect, send once, confirm one record.
13. **Weak network:** use Network Link Conditioner at 100% loss. Sending stops with an error after about 20 seconds.
14. **Storage after days:** do not open the app for several days, then check all saved data.
15. **Share sheet:** use "Add to device calendar", cancel it, and use it again.
