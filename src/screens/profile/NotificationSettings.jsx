import { useCallback, useEffect, useState } from 'react';
import {
    getPermissionStatus, isSupported, refreshNativePermission, requestPermission,
} from '../../services/notificationService.js';
import { isClockTime, loadPrefs, savePrefs } from '../../services/notificationPrefs.js';
import { reminderSummary, syncAllReminders } from '../../services/reminderSync.js';
import { NOTIFICATION_KINDS } from '../../utils/reminders.js';
import { onResume } from '../../utils/lifecycle.js';
import { isNativeApp } from '../../native/platform.js';
import copy from '../../content/ui/settings.js';
import { fill } from '../../content/fill.js';

const KIND_COPY = { event: 'kindEvents', deadline: 'kindDeadlines', milestone: 'kindMilestones', reminder: 'kindReminders' };

function Toggle({ label, hint, checked, disabled, onChange }) {
    return (
        <label className="set-row set-toggle-row">
            <span className="set-label">
                {label}
                {hint && <span className="set-sub">{hint}</span>}
            </span>
            <span className="set-switch">
                <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
                <span className="set-switch-track" />
            </span>
        </label>
    );
}

export default function NotificationSettings() {
    const [prefs, setPrefs] = useState(loadPrefs);
    const [status, setStatus] = useState(getPermissionStatus);
    const [summary, setSummary] = useState(null);
    const [unsaved, setUnsaved] = useState(false);

    // Reads the system setting and the calendar. Opening Settings never asks
    // for permission.
    const refresh = useCallback(async () => {
        try {
            setStatus(await refreshNativePermission());
            setSummary(await reminderSummary());
        } catch {
            setSummary(null);
        }
    }, []);

    useEffect(() => {
        refresh();
        return onResume(refresh);
    }, [refresh]);

    const resync = () => syncAllReminders().catch(() => {}).then(refresh);

    function update(next) {
        setPrefs(next);
        setUnsaved(!savePrefs(next));
        resync();
    }

    async function allow() {
        setStatus(await requestPermission());
        resync();
    }

    const supported = isSupported();
    const waiting = !!summary?.upcoming;

    function statusText() {
        if (!supported) return copy.notificationsUnsupported;
        if (status === 'granted') return copy.notificationsAllowed;
        if (status === 'denied') return isNativeApp() ? copy.notificationsOffInSystem : copy.notificationsBlockedInBrowser;
        return waiting ? copy.notificationsNeedPermission : copy.notificationsNotAllowedYet;
    }

    return (
        <div className="set-card">
            <div className="set-card-title">{copy.notifications}</div>
            <Toggle
                label={copy.calendarReminders}
                hint={copy.calendarRemindersHint}
                checked={prefs.enabled}
                onChange={(enabled) => update({ ...prefs, enabled })}
            />
            {NOTIFICATION_KINDS.map((kind) => (
                <Toggle
                    key={kind}
                    label={copy[KIND_COPY[kind]]}
                    checked={prefs.enabled && prefs.kinds[kind]}
                    disabled={!prefs.enabled}
                    onChange={(on) => update({ ...prefs, kinds: { ...prefs.kinds, [kind]: on } })}
                />
            ))}
            <label className="set-row set-toggle-row">
                <span className="set-label">
                    {copy.allDayReminderTime}
                    <span className="set-sub">{copy.allDayReminderTimeHint}</span>
                </span>
                <input
                    type="time"
                    className="set-time"
                    value={prefs.allDayTime}
                    disabled={!prefs.enabled}
                    // A cleared field keeps the previous time.
                    onChange={(e) => { if (isClockTime(e.target.value)) update({ ...prefs, allDayTime: e.target.value }); }}
                />
            </label>
            <div className="set-notes" role="status">
                <p className="set-sub">{statusText()}</p>
                {supported && !isNativeApp() && <p className="set-sub">{copy.websiteOnlyWhileOpen}</p>}
                {supported && status === 'granted' && summary && (
                    <p className="set-sub">{fill(copy.upcomingReminders, [summary.upcoming])}</p>
                )}
                {summary?.overflow > 0 && <p className="set-sub">{fill(copy.remindersWaitingForRoom, [summary.overflow])}</p>}
                {unsaved && <p className="set-sub">{copy.notificationChoicesNotSaved}</p>}
                {supported && status === 'default' && prefs.enabled && waiting && (
                    <button type="button" className="btn ghost" onClick={allow}>{copy.allowNotifications}</button>
                )}
            </div>
        </div>
    );
}
