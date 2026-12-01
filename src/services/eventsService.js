// ============================================================
// TSA HUB — event catalog from Supabase.
//
// Weighted tag fields (interests, skills, careers) are stored as
// "tag:weight;tag:weight" and parsed here into a { tag: weight }
// object, so scoring can multiply a match by how central that tag
// is to the event. Plain list fields split into arrays.
// ============================================================

import { supabase } from './supabase.js';
import { safeHttpUrl } from '../utils/safeUrl.js';

// "robotics:3;engineering:2" → { robotics: 3, engineering: 2 }
function parseWeighted(raw) {
    const out = {};
    if (!raw) return out;
    raw.split(';').forEach((part) => {
        const t = part.trim();
        if (!t) return;
        const [tag, w] = t.split(':');
        const key = tag.trim().toLowerCase();
        if (key) out[key] = w ? Number(w) : 1;
    });
    return out;
}

function splitList(raw) {
    if (!raw) return [];
    return raw.split(';').map((t) => t.trim().toLowerCase()).filter(Boolean);
}

function parseThemeLinks(raw) {
    if (!raw) return [];
    return raw
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => {
            const i = p.indexOf('|');
            if (i === -1) return { label: 'Document', url: p };
            return { label: p.slice(0, i).trim(), url: p.slice(i + 1).trim() };
        })
        .filter((l) => safeHttpUrl(l.url));
}

const LIST_FIELDS = ['themeLinks', 'projectType', 'buildType', 'projectStyle'];

function isUsableEvent(e) {
    return !!e && typeof e === 'object'
        && typeof e.id === 'string'
        && (e.name === undefined || typeof e.name === 'string')
        && LIST_FIELDS.every((k) => e[k] === undefined || Array.isArray(e[k]));
}

// These links end up in <a href>. Rows cached on the device by an older build
// were not filtered, so the cache gets the same check as a live response.
function withSafeLinks(event) {
    if (!Array.isArray(event?.themeLinks)) return event;
    return { ...event, themeLinks: event.themeLinks.filter((l) => safeHttpUrl(l?.url)) };
}

function fromRow(r) {
    return {
        id: r.id,
        division: r.division,
        name: r.name,
        category: r.category || '',

        eligibility: r.eligibility_text
            ? {
                text: r.eligibility_text,
                teamSize: r.team_size || null,
                per: r.eligibility_per || null,
                individualOk: r.individual_ok === true,
            }
            : null,

        season: r.season || '',
        overview: r.overview || '',
        theme: r.theme || '',
        themeLinks: parseThemeLinks(r.theme_url),

        // weighted maps
        interests: parseWeighted(r.interests),
        skills: parseWeighted(r.skills),
        careers: parseWeighted(r.careers),

        // plain
        projectType: splitList(r.project_type),
        buildType: splitList(r.build_type),
        projectStyle: splitList(r.project_style),
        costBand: (r.cost_band || '').trim(),
        timeBand: (r.time_band || '').trim(),
        difficulty: (r.difficulty || '').trim(),
        materials: (r.materials || '').trim(),
    };
}

export async function fetchEvents() {
    const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('archived', false)
        .order('division', { ascending: true })
        .order('name', { ascending: true });

    if (error) throw error;
    return (data || []).map(fromRow);
}

// Last-good copy of the event list, so the app still opens with events when
// the network is down (airplane mode, spotty conference Wi-Fi).
const CACHE_KEY = 'tsa-hub-events-cache-v1';

export function readCachedEvents() {
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const rows = JSON.parse(raw);
        if (!Array.isArray(rows)) return null;
        // A damaged entry is dropped. One bad row must not crash every screen
        // that lists events each time the app opens offline.
        const usable = rows.filter(isUsableEvent);
        return usable.length > 0 ? usable.map(withSafeLinks) : null;
    } catch {
        return null;
    }
}

export function writeCachedEvents(rows) {
    try {
        if (Array.isArray(rows) && rows.length > 0) localStorage.setItem(CACHE_KEY, JSON.stringify(rows));
    } catch {
        // Storage full or unavailable: the live fetch still worked.
    }
}
