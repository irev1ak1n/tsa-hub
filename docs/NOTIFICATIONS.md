# Local notifications

Last updated 2026-11-30. TSA Hub uses `@capacitor/local-notifications` in the iOS app and the browser Notification API on the website. There is no push service, no OneSignal or Firebase, no server and no account.

## What can remind you

| Source | How it is set | Settings switch |
| --- | --- | --- |
| Personal calendar event | Reminder field in the event form | Calendar events |
| Competition deadline you add | New reminder, Type **Competition deadline** | Competition deadlines |
| Project milestone | New reminder, Type **Project milestone** | Project milestones |
| Other scheduled reminder | New reminder | Other reminders |
| Official TSA date | **Remind me** on the date. Titles containing "deadline" or "due" count as deadlines; the rest as events. | Same two switches |

The app has no project-management feature, so a milestone is a calendar reminder marked as one. It can be marked complete, which cancels its notification.

Timing: eight presets or a custom number of minutes, hours or days (up to 365 days). Official dates offer four presets and can be changed after they are set. Items with no clock time count from 9:00 AM. A time saved by an earlier version still applies, but there is no longer a field to change it. **Settings, Notifications** has one switch for all reminders and one per kind. Turning a switch off keeps the saved reminders and cancels what is scheduled.

## How scheduling works

`src/services/reminderSync.js` works out what should be waiting and makes the device match. It runs at launch, on every return to the app, after a calendar item is saved or deleted, after a notification setting changes and after published content changes. Syncs run one at a time.

- **No duplicates.** Each item has one stable numeric notification id. iOS replaces a request with the same id. Anything pending that no longer belongs to a wanted reminder is cancelled first.
- **iOS limit.** Only the 60 soonest reminders are handed to iOS (the limit is 64 per app). Later ones are added on a later launch or return. Settings says how many are waiting.
- **Edits and deletes** cancel or replace the pending request. Nothing is cancelled if the calendar cannot be read.
- **Time zones.** Dates and times are saved without a zone and mean local time where the device is. They are recalculated on every sync. "N days before" keeps the same clock time across daylight saving changes.
- **No repeats after travel.** The device keeps item ids and fire times (`tsa-hub-reminder-log`), so a reminder that already fired is not scheduled again when its local time comes round again further west.
- **Moved official dates.** A reminder on an official date follows that date if the app's calendar changes it, unless you gave the reminder another date.
- **Last seconds.** Nothing less than 3 seconds ahead is handed to iOS. In version 7.0.7 the plugin's Swift code rejects a past time but still adds the request without a trigger, which would deliver it at once. Check this again after upgrading the plugin.

## Permission

iOS or the browser asks only when you choose a reminder time, tap **Remind me**, or tap **Allow notifications** in Settings (shown only when saved reminders are waiting for permission). Launching the app, opening a form and opening Settings only read the current status. If permission is denied, reminders are still saved and the app explains where to turn notifications on. After you allow them in system settings, returning to the app schedules what is waiting.

## Limitations

- **Website:** a reminder appears only while a TSA Hub tab is open. A closed or suspended tab loses it; reopening arms future ones. Timers more than 5 minutes late are dropped. Some browsers, including Chrome on Android, will not show a notification from a page. This is only detected when the first one fails, and the app then says notifications are unsupported until it is reloaded. Safari on iPhone has no notification API for an ordinary tab.
- **Travel:** the plugin gives iOS a fixed delay, not a local clock time. If you change time zone and do not open TSA Hub, a pending reminder fires at the original moment.
- **Refill:** there is no background task. If more than 60 reminders are waiting, open the app now and then so later ones are added.
- **Official dates** change only with a new app build or published calendar content, and are applied when the app next opens. If TSA's calendar gives a moved event a new id, the reminder keeps its old date.
- **Delivery settings:** Focus, Scheduled Summary, and turning off banners or sounds are the user's choice. The app only sees whether notifications are allowed at all.
- Tapping a notification opens the app. It does not jump to the item.

## Apple requirements

Reviewed 2026-11-30.

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (page dated October 16, 2026), 4.5.4: notifications must not be required for the app to work, must not carry sensitive personal information, and may be used for marketing only with explicit opt-in and an opt-out. The text says "Push Notifications"; TSA Hub meets it anyway. Everything works with notifications off, there is no marketing, and the text is the user's own item title with a fixed sentence. The title can show on the lock screen, subject to the user's preview settings.
- [Asking permission to use notifications](https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications): ask in a context that makes the reason clear. The page could not be loaded during this review; the point comes from search results quoting it.
- **64 pending requests per app:** an Apple engineer confirms the limit on the [developer forums](https://developer.apple.com/forums/thread/811171). No official text was found that settles which requests iOS keeps beyond it, so the app never goes over.
- Local notifications need no push entitlement, APNs key or `Info.plist` usage description, and none was added. The privacy manifest is unchanged: nothing new is collected. The plugin asks for alert, sound and badge permission; TSA Hub sets no badge.

## Privacy

Saved on the device only: calendar items and their reminder settings (IndexedDB), notification choices (`tsa-hub-notification-prefs`) and the fire-time log (`tsa-hub-reminder-log`: item ids, dates and times, no titles). iOS holds each pending notification's title, text and time. Nothing is sent anywhere.

## Automated tests

`npm test` runs these on any computer. The Capacitor plugin, the browser Notification API and the database are stand-ins.

| File | Covers |
| --- | --- |
| `src/services/__tests__/localNotifications.test.js` | Daylight saving, time-zone change, custom timing, kinds, preferences, duplicates, one sync at a time, edit and delete, no repeat after flying west, last-seconds handling, retry after failure, permission states, the 60 cap and refill, moved official dates, browser fire-once, deleted-in-another-tab and unsupported-browser handling |
| `src/services/__tests__/notificationService.native.test.js`, `notificationService.test.js` | Plugin calls, stable ids, unsupported browser |
| `src/native/__tests__/lifecycle.native.test.js` | Repair after restart, permission turned on later, orphan cancellation, failed calendar read |
| `src/services/__tests__/interruptions.test.js` | Long and late browser timers, completed items |

The screens have no component tests (the project has no DOM test environment). On 2026-11-30 they were checked in a desktop browser with a stand-in Notification API: no prompt on opening the form, one prompt on choosing a time, milestone with a custom time saved, per-kind switch changing the upcoming count, and an official-date reminder set and re-timed. The blocked-permission message was checked against the browser's real "denied" state. Real browser notification delivery was not checked.

## Needs a physical iPhone

None of these has been done. Use a TestFlight build and record the iPhone model and iOS version.

1. First reminder shows the iOS prompt; launching the app and opening Settings do not.
2. A reminder 2 minutes ahead arrives with the app in the background, swiped away, and with the phone locked. Repeat after restarting the phone without opening the app.
3. With the app open, a due reminder shows a banner.
4. Edit a reminder's time: only the new time fires. Delete one, complete one and switch its kind off: none fire. Switch it on again: it fires.
5. **Don't Allow** on the prompt: the app explains, nothing crashes. Turn notifications on in iOS Settings, return, and the reminder arrives. Turn them off again and check the message in TSA Hub Settings.
6. Change the iPhone's time zone, open TSA Hub, and check a reminder fires at the new local time. Then change it without opening the app: expect the original moment.
7. After a reminder fires, move the time zone west, open the app, and confirm it does not fire again.
8. Add more than 64 future reminders. Settings reports the waiting ones, the soonest arrives, and a later one is added after reopening.
9. A reminder at the current minute, or a few seconds ahead, never fires early or twice.
10. A title with `%`, quotes and emoji reads correctly in the notification.
11. Focus and Scheduled Summary: delivery follows the iPhone's settings.
12. Update the app over a version with pending reminders: still one notification per item.
13. The date, time, number and switch controls in the form and in Settings are usable at iPhone size and in both themes.
