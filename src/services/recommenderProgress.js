// Event Recommender progress, kept on the device so that closing the app (or
// iOS ending it) does not throw away a half-finished quiz. "Restart quiz" and
// Cancel clear it. Only the quiz choices are stored; results are worked out
// again from them.

import { clearDraft, loadDraft, saveDraft, QUIZ_DRAFT_MS } from '../utils/drafts.js';

const NAME = 'recommender';
const VERSION = 1;

const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

// `defaultOrder` is the current list of interest keys. A saved ranking is used
// only if it still holds exactly those keys, so an app update that changes the
// quiz cannot restore a broken list.
export function normalizeProgress(saved, { defaultOrder, stepCount }) {
    if (!saved || typeof saved !== 'object' || saved.version !== VERSION) return null;
    const sameKeys = (list) => list.length === defaultOrder.length && new Set(list).size === list.length && list.every((k) => defaultOrder.includes(k));
    const intOrder = sameKeys(strings(saved.intOrder)) ? strings(saved.intOrder) : [...defaultOrder];
    const snapshot = sameKeys(strings(saved.snapshot)) ? strings(saved.snapshot) : null;
    const step = Number.isInteger(saved.step) ? Math.min(Math.max(saved.step, 0), stepCount - 1) : 0;
    const placement = saved.placement && typeof saved.placement === 'object' && !Array.isArray(saved.placement) ? saved.placement : {};
    const division = saved.division === 'HS' || saved.division === 'MS' ? saved.division : '';
    return {
        step: division ? step : 0,
        division,
        intOrder,
        snapshot,
        editing: !!saved.editing && !!snapshot,
        workRank: strings(saved.workRank).slice(0, 5),
        careers: strings(saved.careers).slice(0, 3),
        time: typeof saved.time === 'string' ? saved.time : '',
        teamAvail: typeof saved.teamAvail === 'string' ? saved.teamAvail : '',
        placement: Object.fromEntries(Object.entries(placement).filter(([, col]) => col === 'prefer' || col === 'avoid')),
        showResults: !!saved.showResults && !!division,
    };
}

export function loadProgress(options) {
    return normalizeProgress(loadDraft(NAME, QUIZ_DRAFT_MS), options);
}

export function saveProgress(progress) {
    // Nothing chosen yet: there is nothing worth keeping.
    if (!progress.division && progress.step === 0) clearDraft(NAME);
    else saveDraft(NAME, { version: VERSION, ...progress });
}

export function clearProgress() {
    clearDraft(NAME);
}
