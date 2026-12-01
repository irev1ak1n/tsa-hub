import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/UI.jsx';
import { formatTime, parseYmd, ymd } from '../../utils/date.js';
import { KIND_LABEL } from '../../utils/calendarItems.js';
import { DEFAULT_PERSONAL_COLOR, PRESET_EVENT_COLORS, resolveItemColor } from '../../utils/color.js';
import {
    CUSTOM_UNITS, REMINDER_OPTIONS, computeReminderFireAt, defaultReminder, describeReminder, isUntimed,
    joinMinutes, normalizeReminder, notificationKind, reminderLabel, splitMinutes,
} from '../../utils/reminders.js';
import { loadPrefs } from '../../services/notificationPrefs.js';
import { getPermissionStatus, isSupported as notificationsSupported, refreshNativePermission, requestPermission } from '../../services/notificationService.js';
import { genId } from '../../services/personalCalendarDb.js';
import { onResume } from '../../utils/lifecycle.js';
import { clearDraft, loadDraft, saveDraft, FORM_DRAFT_MS } from '../../utils/drafts.js';
import { isNativeApp } from '../../native/platform.js';
import { addEvent as addToDeviceCalendar } from '../../services/deviceCalendarService.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';
import copy from '../../content/ui/calendar-panels.js';
import { fill } from '../../content/fill.js';

const WEEKDAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function formatDateRange(item) {
    const start = parseYmd(item.startDate);
    const end = parseYmd(item.endDate || item.startDate);
    if (!start) return '';
    const startLabel = `${MONTHS[start.getMonth()]} ${start.getDate()}, ${start.getFullYear()}`;
    let label = startLabel;
    if (end && ymd(end) !== ymd(start)) {
        const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
        label += ` - ${sameMonth ? `${end.getDate()}, ${end.getFullYear()}` : `${MONTHS[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`}`;
    }
    if (!item.allDay && item.startTime) {
        label += ` · ${formatTime(item.startTime)}`;
        if (item.endTime) label += ` - ${formatTime(item.endTime)}`;
    } else if (item.allDay) {
        label += copy.allDay;
    }
    return label;
}

// ── Day detail panel — same modal shell as the rest of the app ──────────
export function DayPanel({ date, items, onClose, onOpenItem, onAdd }) {
    if (!date) return null;
    const official = items.filter((i) => i.kind === 'official');
    const personal = items.filter((i) => i.kind === 'personal-event');
    const reminders = items.filter((i) => i.kind === 'personal-reminder');

    return (
        <div className="rec-modal-backdrop" onClick={onClose}>
            <div className="rec-modal" onClick={(e) => e.stopPropagation()}>
                <div className="rec-modal-head">
                    <div>
                        <div className="cal-panel-weekday">{WEEKDAYS_FULL[date.getDay()]}</div>
                        <h3 className="rec-modal-title">{MONTHS[date.getMonth()]} {date.getDate()}, {date.getFullYear()}</h3>
                    </div>
                    <button className="rec-modal-close" onClick={onClose} aria-label={copy.close}>×</button>
                </div>

                <div className="rec-modal-body">
                    <button type="button" className="cal-add-btn" onClick={onAdd}>
                        <Icon name="plus" size={14} />{copy.addForThisDay}</button>

                    {items.length === 0 && (
                        <p className="cal-empty" style={{ marginTop: 14 }}>{copy.nothingScheduledForThisDay}</p>
                    )}

                    {official.length > 0 && (
                        <div className="cal-panel-group">
                            <div className="cal-panel-group-title">{copy.officialTsa}</div>
                            {official.map((it) => (
                                <ItemRow key={it.id} item={it} onClick={() => onOpenItem(it)} />
                            ))}
                        </div>
                    )}
                    {personal.length > 0 && (
                        <div className="cal-panel-group">
                            <div className="cal-panel-group-title">{copy.personal}</div>
                            {personal.map((it) => (
                                <ItemRow key={it.id} item={it} onClick={() => onOpenItem(it)} />
                            ))}
                        </div>
                    )}
                    {reminders.length > 0 && (
                        <div className="cal-panel-group">
                            <div className="cal-panel-group-title">{copy.reminders}</div>
                            {reminders.map((it) => (
                                <ItemRow key={it.id} item={it} onClick={() => onOpenItem(it)} />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function ItemRow({ item, onClick }) {
    const { bg } = resolveItemColor(item);
    const timeLabel = item.allDay ? copy.allDay2 : item.startTime ? `${formatTime(item.startTime)}${item.endTime ? ` - ${formatTime(item.endTime)}` : ''}` : '';
    return (
        <button type="button" className={`cal-item-row ${item.completed ? 'is-completed' : ''}`} onClick={onClick}>
            <span className="cal-item-row-dot" style={{ background: bg }} />
            <span className="cal-item-row-text">
                <span className="cal-item-row-title">{item.title}</span>
                {timeLabel && <span className="cal-item-row-time">{timeLabel}</span>}
            </span>
            {item.kind === 'personal-reminder' && item.completed && <Icon name="check" size={14} />}
        </button>
    );
}

// ── Item details (official read-only, or personal edit/delete/complete) ──
export function ItemDetailsModal({ item, onClose, onEdit, onDelete, onToggleComplete, officialReminder, onSetOfficialReminder, onRemoveOfficialReminder }) {
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [addingToCalendar, setAddingToCalendar] = useState(false);
    const [calendarNote, setCalendarNote] = useState('');
    // Keyed on the id: re-reading the calendar (for example when the app comes
    // back) must not close a delete confirmation the user is looking at.
    useEffect(() => { setConfirmingDelete(false); setCalendarNote(''); }, [item?.id]);
    if (!item) return null;

    const editable = item.kind !== 'official';
    const { bg } = resolveItemColor(item);

    async function handleAddToDeviceCalendar() {
        setAddingToCalendar(true);
        const result = await addToDeviceCalendar(item);
        setAddingToCalendar(false);
        setCalendarNote(result.ok ? copy.calendarFileDownloadedOpenIt : copy.couldntCreateACalendarFile);
    }

    return (
        <div className="rec-modal-backdrop" onClick={onClose}>
            <div className="rec-modal" onClick={(e) => e.stopPropagation()}>
                <div className="rec-modal-head">
                    <h3 className="rec-modal-title">
                        <span className="cal-title-dot" style={{ background: bg }} />
                        {item.title}
                    </h3>
                    <button className="rec-modal-close" onClick={onClose} aria-label={copy.close}>×</button>
                </div>
                <div className="rec-modal-body">
                    <div className="rec-modal-section" style={{ marginTop: 0 }}>
                        <div className="rec-fact">
                            <span className="rec-fact-label">{copy.date}</span>
                            <span className="rec-fact-value">{formatDateRange(item)}</span>
                        </div>
                        <div className="rec-fact">
                            <span className="rec-fact-label">{copy.type}</span>
                            <span className="rec-fact-value">{KIND_LABEL[item.kind]}{item.category ? ` · ${item.category}` : ''}</span>
                        </div>
                        {item.location && (
                            <div className="rec-fact">
                                <span className="rec-fact-label">{copy.location}</span>
                                <span className="rec-fact-value">{item.location}</span>
                            </div>
                        )}
                        {item.kind === 'personal-reminder' && (
                            <div className="rec-fact">
                                <span className="rec-fact-label">{copy.status}</span>
                                <span className="rec-fact-value">{item.completed ? copy.completed : copy.notCompleted}</span>
                            </div>
                        )}
                        {item.kind !== 'official' && item.reminder?.enabled && (
                            <div className="rec-fact">
                                <span className="rec-fact-label">{copy.reminder}</span>
                                <span className="rec-fact-value">{describeReminder(item.reminder.minutesBefore) || copy.on}</span>
                            </div>
                        )}
                    </div>

                    {item.description && (
                        <div className="rec-modal-section">
                            <div className="rec-modal-section-title">{item.kind === 'official' ? copy.description : copy.notes}</div>
                            <p className="rec-modal-desc" style={{ margin: 0 }}>{item.description}</p>
                        </div>
                    )}

                    {item.kind === 'official' && safeHttpUrl(item.sourceUrl) && (() => {
                        const provider = item.raw?.source?.provider || copy.nationalTsa;
                        return (
                            <div className="rec-modal-section">
                                <div className="rec-modal-section-title">{copy.officialResources}</div>
                                <a href={safeHttpUrl(item.sourceUrl)} target="_blank" rel="noreferrer" className="eth-resource-row">
                                    <span className="eth-resource-ico"><Icon name="external-link" size={14} /></span>
                                    <span className="eth-resource-text">
                                        <span className="eth-resource-title">{fill(copy.viewOn0, [provider])}</span>
                                        <span className="eth-resource-label">{provider}</span>
                                    </span>
                                    <Icon name="external-link" size={14} />
                                </a>
                            </div>
                        );
                    })()}

                    {item.kind === 'official' && (
                        <OfficialReminderControl
                            existing={officialReminder}
                            onSet={(minutesBefore) => onSetOfficialReminder(item.raw, minutesBefore)}
                            onRemove={() => onRemoveOfficialReminder(item.raw.id)}
                        />
                    )}

                    <div className="rec-modal-section">
                        <button type="button" className="btn ghost" onClick={handleAddToDeviceCalendar} disabled={addingToCalendar}>
                            <Icon name="download" size={15} />{copy.addToDeviceCalendar}</button>
                        {calendarNote && <p className="cal-inline-note">{calendarNote}</p>}
                    </div>

                    {editable && (
                        <div className="cal-modal-actions">
                            {item.kind === 'personal-reminder' && (
                                <button type="button" className="btn ghost" onClick={() => onToggleComplete(item)}>
                                    <Icon name="check" size={15} /> {item.completed ? copy.markIncomplete : copy.markComplete}
                                </button>
                            )}
                            <button type="button" className="btn ghost" onClick={() => onEdit(item)}>
                                <Icon name="edit" size={15} />{copy.edit}</button>
                            {!confirmingDelete ? (
                                <button type="button" className="btn ghost cal-danger" onClick={() => setConfirmingDelete(true)}>
                                    <Icon name="trash" size={15} />{copy.delete}</button>
                            ) : (
                                <span className="cal-confirm-delete">{copy.deleteThis}{item.kind === 'personal-reminder' ? 'reminder' : 'event'}?
                                    <button type="button" className="btn ghost" onClick={() => setConfirmingDelete(false)}>{copy.cancel}</button>
                                    <button type="button" className="btn ghost cal-danger" onClick={() => onDelete(item)}>{copy.delete2}</button>
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// Notification permission can be changed in system settings while the app is in
// the background, so it is read again on the way back.
function usePermissionStatus() {
    const [status, setStatus] = useState(getPermissionStatus());
    useEffect(() => {
        // Reads the current setting; never shows the system prompt.
        const refresh = () => { refreshNativePermission().then(setStatus).catch(() => {}); };
        refresh();
        return onResume(refresh);
    }, []);
    return [status, setStatus];
}

// A personal reminder attached to a read-only Official TSA Calendar event.
// The official event itself is never modified — this only ever creates,
// updates, or removes the user's own linked personal-reminder item.
const OFFICIAL_REMINDER_OPTIONS = REMINDER_OPTIONS.filter((o) => ['m30', 'h1', 'd1', 'w1'].includes(o.id));

function OfficialReminderControl({ existing, onSet, onRemove }) {
    const [minutesBefore, setMinutesBefore] = useState(existing?.reminder?.minutesBefore ?? OFFICIAL_REMINDER_OPTIONS[0].minutesBefore);
    const [status, setStatus] = usePermissionStatus();

    async function handleSet(value) {
        if (notificationsSupported() && status !== 'granted') {
            const result = await requestPermission();
            setStatus(result);
        }
        onSet(value);
    }

    return (
        <div className="rec-modal-section">
            <div className="rec-modal-section-title">{copy.personalReminder}</div>
            {existing ? (
                <div className="cal-official-reminder">
                    <span>{copy.reminderSetFor}{describeReminder(existing.reminder?.minutesBefore) || 'on'}.</span>
                    <select value={existing.reminder?.minutesBefore} onChange={(e) => handleSet(Number(e.target.value))} aria-label={copy.changeReminderTime}>
                        {!OFFICIAL_REMINDER_OPTIONS.some((o) => o.minutesBefore === existing.reminder?.minutesBefore) && (
                            <option value={existing.reminder?.minutesBefore}>{describeReminder(existing.reminder?.minutesBefore)}</option>
                        )}
                        {OFFICIAL_REMINDER_OPTIONS.map((o) => <option key={o.id} value={o.minutesBefore}>{o.label}</option>)}
                    </select>
                    <button type="button" className="btn ghost" onClick={onRemove}>{copy.remove}</button>
                </div>
            ) : (
                <div className="cal-official-reminder">
                    <select value={minutesBefore} onChange={(e) => setMinutesBefore(Number(e.target.value))} aria-label={copy.remindMe}>
                        {OFFICIAL_REMINDER_OPTIONS.map((o) => <option key={o.id} value={o.minutesBefore}>{o.label}</option>)}
                    </select>
                    <button type="button" className="btn ghost" onClick={() => handleSet(minutesBefore)}>{copy.remindMe}</button>
                </div>
            )}
            {status === 'denied' && <p className="cal-inline-note">
                    {isNativeApp()
                        ? copy.notificationsAreTurnedOffFor
                        : copy.notificationsAreBlockedForThis}
                </p>}
            {existing && <ReminderWarnings item={existing} />}
        </div>
    );
}

// ── Create / edit form ────────────────────────────────────────────────────
function addHour(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    const total = (h * 60 + m + 60) % (24 * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function blankDraft(type, defaultDate, defaultStartTime) {
    const hasStartTime = type === 'event' && !!defaultStartTime;
    return {
        // Chosen now so that saving this draft twice cannot create two items.
        id: genId(),
        type,
        title: '',
        allDay: type === 'reminder' ? false : !hasStartTime,
        startDate: defaultDate,
        endDate: defaultDate,
        startTime: defaultStartTime || '',
        endTime: hasStartTime ? addHour(defaultStartTime) : '',
        location: '',
        notes: '',
        completed: false,
        color: DEFAULT_PERSONAL_COLOR,
        reminder: defaultReminder(),
        reminderKind: '',
    };
}

function draftFromItem(raw) {
    return {
        type: raw.type,
        title: raw.title,
        allDay: raw.type === 'reminder' ? false : !!raw.allDay,
        startDate: raw.startDate,
        endDate: raw.endDate || raw.startDate,
        startTime: raw.startTime || '',
        reminder: normalizeReminder(raw.reminder),
        reminderKind: raw.reminderKind || '',
        endTime: raw.endTime || '',
        location: raw.location || '',
        notes: raw.notes || '',
        completed: !!raw.completed,
        color: raw.color || DEFAULT_PERSONAL_COLOR,
    };
}

function ColorPicker({ value, onChange }) {
    return (
        <div className="cal-field">
            <span>{copy.eventColor}</span>
            <div className="cal-color-row">
                {PRESET_EVENT_COLORS.map((c) => (
                    <button
                        key={c.value}
                        type="button"
                        className={`cal-swatch ${value.toLowerCase() === c.value.toLowerCase() ? 'is-active' : ''}`}
                        style={{ background: c.value }}
                        onClick={() => onChange(c.value)}
                        aria-label={c.label}
                        title={c.label}
                    />
                ))}
                <label className="cal-swatch cal-swatch-custom" style={{ background: value }} title={copy.customColor}>
                    <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={copy.customColor} />
                </label>
            </div>
        </div>
    );
}

// Reasons a saved reminder will not alert, beyond system permission.
function ReminderWarnings({ item }) {
    const prefs = loadPrefs();
    if (!item.reminder?.enabled || item.completed) return null;
    const fireAt = computeReminderFireAt(item, item.reminder.minutesBefore, { allDayTime: prefs.allDayTime });
    const switchedOff = !prefs.enabled || !prefs.kinds[notificationKind(item)];
    return (
        <>
            {switchedOff && <p className="cal-inline-note">{copy.turnedOffInSettings}</p>}
            {fireAt && fireAt.getTime() <= Date.now() && <p className="cal-inline-note">{copy.reminderTimeHasPassed}</p>}
        </>
    );
}

function CustomTiming({ minutesBefore, onChange }) {
    const [amount, setAmount] = useState(() => String(splitMinutes(minutesBefore).amount));
    const [unit, setUnit] = useState(() => splitMinutes(minutesBefore).unit);

    // An unfinished or out-of-range number leaves the last good value in place.
    function update(nextAmount, nextUnit) {
        setAmount(nextAmount);
        setUnit(nextUnit);
        const total = joinMinutes(nextAmount, nextUnit);
        if (total !== null) onChange(total);
    }

    return (
        <>
            <div className="cal-field-grid">
                <label className="cal-field">
                    <span>{copy.howLongBefore}</span>
                    <input type="number" inputMode="numeric" min="0" step="1" value={amount} onChange={(e) => update(e.target.value, unit)} />
                </label>
                <label className="cal-field">
                    <span>{copy.timeUnit}</span>
                    <select value={unit} onChange={(e) => update(amount, e.target.value)}>
                        {CUSTOM_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
                    </select>
                </label>
            </div>
            {joinMinutes(amount, unit) === null && <p className="cal-form-error">{copy.enterAWholeNumber}</p>}
        </>
    );
}

// Notification permission is requested only here and on an official date's
// Remind me button — the moment the user actually turns a reminder on — never
// on app load or on opening this form.
function ReminderField({ item, onChange }) {
    const [status, setStatus] = usePermissionStatus();
    const reminder = item.reminder;
    const [custom, setCustom] = useState(() => reminder.enabled && !reminderLabel(reminder.minutesBefore));
    const selectValue = !reminder.enabled ? 'none' : custom ? 'custom' : reminder.minutesBefore;

    async function handleChange(value) {
        setCustom(value === 'custom');
        if (value === 'none') {
            onChange({ enabled: false, minutesBefore: null });
            return;
        }
        // Switching to a custom time starts from what was chosen before.
        const minutesBefore = value === 'custom' ? (reminder.minutesBefore ?? 120) : Number(value);
        // Kept before the prompt: iOS may close the app while it is showing.
        onChange({ enabled: true, minutesBefore });
        if (notificationsSupported() && status !== 'granted') {
            setStatus(await requestPermission());
        }
    }

    return (
        <div className="cal-field">
            <label className="cal-field">
                <span>{copy.reminder}</span>
                <select value={selectValue} onChange={(e) => handleChange(e.target.value)}>
                    <option value="none">{copy.noReminder}</option>
                    {REMINDER_OPTIONS.map((o) => <option key={o.id} value={o.minutesBefore}>{o.label}</option>)}
                    <option value="custom">{copy.customTime}</option>
                </select>
            </label>
            {reminder.enabled && custom && (
                <CustomTiming minutesBefore={reminder.minutesBefore} onChange={(minutesBefore) => onChange({ enabled: true, minutesBefore })} />
            )}
            {reminder.enabled && isUntimed(item) && (
                <p className="cal-inline-note">{fill(copy.allDayCountsFromTime, [formatTime(loadPrefs().allDayTime)])}</p>
            )}
            {reminder.enabled && status === 'default' && notificationsSupported() && (
                <p className="cal-inline-note">{copy.allowNotificationsSoTsaHub}</p>
            )}
            {reminder.enabled && status === 'denied' && (
                <p className="cal-inline-note">
                    {isNativeApp()
                        ? copy.notificationsAreTurnedOffFor
                        : copy.notificationsAreBlockedForThis}
                </p>
            )}
            {reminder.enabled && !notificationsSupported() && (
                <p className="cal-inline-note">{copy.thisBrowserDoesntSupportNotifications}</p>
            )}
            {reminder.enabled && status === 'granted' && (
                <p className="cal-inline-note">
                    {isNativeApp()
                        ? copy.youllGetANotificationAt
                        : copy.whileTsaHubIsOpen}
                </p>
            )}
            {item.startDate && <ReminderWarnings item={item} />}
        </div>
    );
}

export function ItemEditorModal({ open, editing, defaultDate, defaultStartTime, defaultType, onSave, onCancel }) {
    // Names what this form is for, so a kept draft only returns to the same one.
    // A saved edit changes updatedAt, which retires any older draft of it.
    const slot = editing
        ? `edit:${editing.id}:${editing.updatedAt || ''}`
        : `new:${defaultType || 'event'}:${defaultDate}:${defaultStartTime || ''}`;

    function startingDraft() {
        const base = editing ? draftFromItem(editing) : blankDraft(defaultType || 'event', defaultDate, defaultStartTime);
        const kept = loadDraft('calendar', FORM_DRAFT_MS);
        return kept?.slot === slot && kept.draft ? { ...base, ...kept.draft } : base;
    }

    const [draft, setDraft] = useState(() => (open ? startingDraft() : blankDraft(defaultType || 'event', defaultDate, defaultStartTime)));
    const [err, setErr] = useState('');
    const saving = useRef(false);

    // Fill the form only when it opens or switches item. The parent passes a new
    // `editing` object on ordinary re-renders, which must not wipe typed changes.
    useEffect(() => {
        if (!open) return;
        setDraft(startingDraft());
        setErr('');
        saving.current = false;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, slot]);

    if (!open) return null;

    // Every change is written down at once: iOS may close the app without warning.
    function set(patch) {
        setDraft((d) => {
            const next = { ...d, ...patch };
            saveDraft('calendar', { slot, draft: next });
            return next;
        });
    }

    // Cancel throws the draft away. Closing with the X or by tapping outside
    // keeps it, since both are easy to hit by accident.
    function handleDiscard() {
        clearDraft('calendar');
        onCancel();
    }

    function validate() {
        if (!draft.title.trim()) return copy.giveItATitle;
        if (!draft.startDate) return copy.pickAStartDate;
        const end = draft.endDate || draft.startDate;
        if (end < draft.startDate) return copy.endDateCantBeBefore;
        if (draft.type === 'event' && !draft.allDay) {
            if (!draft.startTime || !draft.endTime) return copy.setAStartAndEnd;
            if (end === draft.startDate && draft.endTime <= draft.startTime) return copy.endTimeMustBeAfter;
        }
        return '';
    }

    async function handleSave() {
        if (saving.current) return;
        const problem = validate();
        if (problem) { setErr(problem); return; }
        const clean = { ...draft, title: draft.title.trim(), endDate: draft.endDate || draft.startDate };
        if (clean.type === 'reminder') {
            clean.allDay = !clean.startTime;
            clean.endDate = clean.startDate;
            clean.endTime = '';
            delete clean.color;
        } else {
            // Sent as empty, not left out: an edit is laid over the old record.
            clean.reminderKind = '';
        }
        saving.current = true;
        try {
            await onSave(clean);
            clearDraft('calendar');
        } catch {
            setErr(copy.couldntSaveThisYourChanges);
        } finally {
            saving.current = false;
        }
    }

    return (
        <div className="rec-modal-backdrop" onClick={onCancel}>
            <div className="rec-modal" onClick={(e) => e.stopPropagation()}>
                <div className="rec-modal-head">
                    <h3 className="rec-modal-title">{editing ? copy.edit2 : copy.new} {draft.type === 'reminder' ? 'reminder' : 'event'}</h3>
                    <button className="rec-modal-close" onClick={onCancel} aria-label={copy.close}>×</button>
                </div>
                <div className="rec-modal-body">
                    {!editing && (
                        <div className="cal-segmented">
                            <button type="button" className={draft.type === 'event' ? 'is-active' : ''} onClick={() => set({ type: 'event', allDay: true })}>{copy.event}</button>
                            <button type="button" className={draft.type === 'reminder' ? 'is-active' : ''} onClick={() => set({ type: 'reminder', allDay: false })}>{copy.reminder}</button>
                        </div>
                    )}

                    <label className="cal-field">
                        <span>{copy.title}</span>
                        <input
                            type="text"
                            value={draft.title}
                            onChange={(e) => set({ title: e.target.value })}
                            placeholder={draft.type === 'reminder' ? copy.eGFinishPresentation : copy.eGTeamMeeting}
                            autoFocus
                        />
                    </label>

                    {draft.type === 'reminder' && !editing?.linkedOfficialEventId && (
                        <label className="cal-field">
                            <span>{copy.type}</span>
                            <select value={draft.reminderKind} onChange={(e) => set({ reminderKind: e.target.value })}>
                                <option value="">{copy.reminder}</option>
                                <option value="deadline">{copy.competitionDeadline}</option>
                                <option value="milestone">{copy.projectMilestone}</option>
                            </select>
                        </label>
                    )}

                    {draft.type === 'event' && (
                        <label className="cal-field cal-field-row">
                            <span>{copy.allDay2}</span>
                            <input type="checkbox" checked={draft.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
                        </label>
                    )}

                    <div className="cal-field-grid">
                        <label className="cal-field">
                            <span>{copy.startDate}</span>
                            <input type="date" value={draft.startDate} onChange={(e) => set({ startDate: e.target.value, endDate: draft.endDate < e.target.value ? e.target.value : draft.endDate })} />
                        </label>
                        {draft.type === 'event' && (
                            <label className="cal-field">
                                <span>{copy.endDate}</span>
                                <input type="date" value={draft.endDate} min={draft.startDate} onChange={(e) => set({ endDate: e.target.value })} />
                            </label>
                        )}
                    </div>

                    {draft.type === 'event' && !draft.allDay && (
                        <div className="cal-field-grid">
                            <label className="cal-field">
                                <span>{copy.startTime}</span>
                                <input type="time" value={draft.startTime} onChange={(e) => set({ startTime: e.target.value })} />
                            </label>
                            <label className="cal-field">
                                <span>{copy.endTime}</span>
                                <input type="time" value={draft.endTime} onChange={(e) => set({ endTime: e.target.value })} />
                            </label>
                        </div>
                    )}

                    {draft.type === 'reminder' && (
                        <label className="cal-field">
                            <span>{copy.timeOptional}</span>
                            <input type="time" value={draft.startTime} onChange={(e) => set({ startTime: e.target.value })} />
                        </label>
                    )}

                    <ReminderField
                        // Remounted per form, so a custom-time choice never carries over.
                        key={slot}
                        item={{ ...draft, linkedOfficialEventId: editing?.linkedOfficialEventId }}
                        onChange={(reminder) => set({ reminder })}
                    />

                    {draft.type === 'event' && (
                        <label className="cal-field">
                            <span>{copy.locationOptional}</span>
                            <input type="text" value={draft.location} onChange={(e) => set({ location: e.target.value })} placeholder={copy.eGRoom204} />
                        </label>
                    )}

                    <label className="cal-field">
                        <span>{copy.notesOptional}</span>
                        <textarea rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
                    </label>

                    {draft.type === 'event' && (
                        <ColorPicker value={draft.color} onChange={(color) => set({ color })} />
                    )}

                    {editing && draft.type === 'reminder' && (
                        <label className="cal-field cal-field-row">
                            <span>{copy.completed}</span>
                            <input type="checkbox" checked={draft.completed} onChange={(e) => set({ completed: e.target.checked })} />
                        </label>
                    )}

                    {err && <p className="cal-form-error">{err}</p>}

                    <div className="cal-modal-actions" style={{ marginTop: 6 }}>
                        <button type="button" className="btn ghost" onClick={handleDiscard}>{copy.cancel}</button>
                        <button type="button" className="btn primary" onClick={handleSave}>{copy.save}</button>
                    </div>
                </div>
            </div>
        </div>
    );
}
