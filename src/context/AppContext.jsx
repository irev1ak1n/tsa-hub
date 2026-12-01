import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchEvents, readCachedEvents, writeCachedEvents } from '../services/eventsService.js';
import { setEvents } from '../data/events.js';
import { EMPTY_STATE, STATE_KEY, loadState, parseState } from './appState.js';
import { createEventsRefresher } from '../services/eventsRefresher.js';
import { requestReminderSync } from '../services/reminderSync.js';
import { PREFS_KEY } from '../services/notificationPrefs.js';
import { onOnline, onResume } from '../utils/lifecycle.js';
import { pruneDrafts } from '../utils/drafts.js';
import { createContentSync, delivery } from '../cms/runtime.js';

const EVENTS_TIMEOUT_MS = 20000;

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [state, setState] = useState(loadState);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  const reloadEvents = useCallback(() => {
    setEventsError(false);
    setEventsLoading(true);
    setEventsAttempt((n) => n + 1);
  }, []);

  // Persist everything (there is no account, so all state is local).
  useEffect(() => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {
    }
  }, [state]);

  // In a browser, another open tab may save newer choices. Adopt them, so this
  // tab does not later overwrite them with its older copy.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === STATE_KEY && e.newValue) setState(parseState(e.newValue));
      if (e.key === PREFS_KEY) requestReminderSync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Startup and every return to the app: drop expired drafts and make sure the
  // scheduled notifications match the saved calendar.
  useEffect(() => {
    const tidy = () => {
      pruneDrafts();
      requestReminderSync();
    };
    tidy();
    return onResume(tidy);
  }, []);

  // Published text, links and images. Changing contentVersion redraws every
  // screen with the new content.
  const [contentVersion, setContentVersion] = useState(0);
  useEffect(() => {
    if (!delivery) return undefined;
    // Published content can move official dates and reword notifications.
    const sync = createContentSync({ onChange: () => { setContentVersion((n) => n + 1); requestReminderSync(); } });
    sync.start();
    const offResume = onResume(() => { sync.resume(); });
    const offOnline = onOnline(() => { sync.online(); });
    return () => { offResume(); offOnline(); };
  }, []);

  // The event list was only read at launch. Read it again, quietly, when the
  // app returns after a while or the connection comes back.
  const [, setEventsVersion] = useState(0);
  const [refresher] = useState(() => createEventsRefresher({
    fetchRows: fetchEvents,
    apply: (rows) => {
      setEvents(rows);
      writeCachedEvents(rows);
      setEventsError(false);
      setEventsLoading(false);
      setEventsVersion((n) => n + 1);
    },
  }));
  useEffect(() => {
    const refresh = () => { refresher.refreshIfStale(); };
    const offResume = onResume(refresh);
    const offOnline = onOnline(refresh);
    return () => { offResume(); offOnline(); };
  }, [refresher]);

  // Apply the chosen theme to the document root so token overrides kick in.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme || 'dark');
  }, [state.theme]);

  // Events are read anonymously (no login required).
  useEffect(() => {
    let alive = true;
    // Offline or slow: fall back to the last good copy, if there is one.
    const useCachedOrFail = () => {
      refresher.markStale();
      const cached = readCachedEvents();
      if (cached) {
        setEvents(cached);
        setEventsError(false);
      } else {
        setEvents([]);
        setEventsError(true);
      }
    };
    const timer = setTimeout(() => {
      if (!alive) return;
      useCachedOrFail();
      setEventsLoading(false);
    }, EVENTS_TIMEOUT_MS);
    fetchEvents()
        .then((rows) => {
          if (!alive) return;
          setEvents(rows);
          setEventsError(false);
          writeCachedEvents(rows);
          refresher.markFresh();
          // A reply that arrives after the timeout still has to reach the screen.
          setEventsVersion((n) => n + 1);
        })
        .catch(() => {
          if (!alive) return;
          useCachedOrFail();
        })
        .finally(() => {
          clearTimeout(timer);
          if (alive) setEventsLoading(false);
        });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [eventsAttempt, refresher]);

  const actions = {
    // ---- preferences ----
    setName(name) {
      setState((s) => ({ ...s, prefs: { ...s.prefs, name } }));
    },
    setStatePref(stateName) {
      setState((s) => ({ ...s, prefs: { ...s.prefs, state: stateName } }));
    },

    // ---- theme ----
    setTheme(theme) {
      setState((s) => ({ ...s, theme: theme === 'light' ? 'light' : 'dark' }));
    },
    toggleTheme() {
      setState((s) => ({ ...s, theme: s.theme === 'light' ? 'dark' : 'light' }));
    },

    // ---- my events ----
    addEvent(eventId) {
      setState((s) => {
        if (s.myEvents.includes(eventId)) return s;
        return { ...s, myEvents: [...s.myEvents, eventId] };
      });
    },

    removeEvent(eventId) {
      setState((s) => ({
        ...s,
        myEvents: s.myEvents.filter((id) => id !== eventId),
      }));
    },

    // ---- home quick actions ----
    setQuickActions(ids) {
      setState((s) => ({ ...s, quickActions: ids }));
    },

    // ---- coach ----
    bumpCoach() {
      setState((s) => ({ ...s, coachCount: s.coachCount + 1 }));
    },

    resetAll() {
      localStorage.removeItem(STATE_KEY);
      setState(EMPTY_STATE);
    },
  };

  return (
      <Ctx.Provider
          value={{
            ...state,
            ...actions,
            eventsLoading,
            eventsError,
            reloadEvents,
            contentVersion,
            // back-compat shims (there is no account/profile or chats anymore)
            profile: null,
            unreadTotal: 0,
            unreadFor: () => 0,
          }}
      >
        {children}
      </Ctx.Provider>
  );
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}