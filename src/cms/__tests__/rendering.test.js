// Every page, quiz step and dialog, rendered with published content applied.
// Each editable string is tagged, so visible text without a tag is text the
// content system cannot reach. New uncovered text makes this test fail: move it
// into a content document, or add it below with the reason.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import eventRows from './fixtures/events.json';

vi.mock('../../context/AppContext.jsx', () => {
    const noop = () => {};
    const app = {
        prefs: { name: '', state: 'Ohio' }, theme: 'dark', myEvents: ['hs-coding'], coachCount: 0, quickActions: null, profile: null,
        eventsLoading: false, eventsError: false, reloadEvents: noop, addEvent: noop, removeEvent: noop,
        setStatePref: noop, setTheme: noop, toggleTheme: noop, setQuickActions: noop, contentVersion: 0,
    };
    return { useApp: () => app, AppProvider: ({ children }) => children };
});
const query = { rows: [] };
vi.mock('../../services/supabase.js', () => {
    const chain = { select: () => chain, eq: () => chain, order: () => chain, then: (resolve) => resolve({ data: query.rows, error: null }) };
    return { supabase: { from: () => chain } };
});

const TAG = '§';
const SUPABASE = 'https://project.supabase.co';
const options = { supabaseUrl: SUPABASE };

// Fields that are identifiers or addresses, never display text.
const NOT_TEXT = new Set(['id', 'key', 'icon', 'iconColor', 'color', 'svg', 'img', 'url', 'href', 'to', 'route', 'officialUrl', 'type', 'category', 'division', 'kind', 'startDate', 'endDate', 'date', 'role', 'emoji', 'eventId', 'state', 'sourceType', 'status', 'email', 'phone', 'tollFree', 'value', 'tel']);

// Visible text that is deliberately not a content field, with why.
const EXCEPTIONS = [
    [/^(HS|MS|MS\/HS)$/, 'division codes the app filters by'],
    [/^(Computing &amp; Coding|Engineering &amp; Design|Manufacturing &amp; Transportation|Architecture &amp; Construction|Digital Media|Communication &amp; Leadership|Science &amp; Health|Business &amp; Marketing)$/, 'category filter keys, matched against competition records'],
    [/^OH$/, 'postal abbreviation of the chosen state (Ohio in this test) on the calendar button'],
    [/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat|Saturday)$/, 'weekday names produced by date formatting'],
    [/^(January|February|March|April|May|June|July|August|September|October|November|December|NOV|DEC)\b[\w ,·:]*(\d|AM|PM)[\w ,·:]*$/, 'dates formatted from stored dates'],
    [/@(tsaweb\.org|redcross\.org)$/, 'email fields (editable, but never tagged by this test)'],
    [/^tsastudentshub@gmail\.com$/, 'contact address shown as link text inside a legal document (editable there)'],
    [/^(President|Vice President|Secretary|Treasurer|Reporter|Sergeant-at-Arms)$/, 'officer role fields (editable, but never tagged by this test)'],
    [/(PDF|\(CSV\)|\(PPTX\)|Template|Weights|^Source)$/, 'resource names from competition records'],
    [/^(Official|Mine)$/, 'sample items made up by this test'],
];

const tagAll = (v) => (Array.isArray(v) ? v.map(tagAll) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tagAll(x)])) : typeof v === 'string' && /[A-Za-z]{2,}/.test(v) ? TAG + v : v);
function tag(value, key) {
    if (Array.isArray(value)) return value.map((v) => tag(v, key));
    if (value && typeof value === 'object') return value.$ref ? value : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tag(v, k)]));
    if (typeof value !== 'string' || !/[A-Za-z]{2,}/.test(value)) return value;
    return NOT_TEXT.has(key) || /^(https?:|mailto:|tel:|asset:|\/)/.test(value) || /^\d{4}-\d\d-\d\d/.test(value) ? value : TAG + value;
}

let cms;
let eventsData;
let AppRoutes;
let ids;
const render = (path) => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [path] }, h(AppRoutes)));

async function loadEvents(rows) {
    query.rows = rows;
    const { fetchEvents } = await import('../../services/eventsService.js');
    eventsData.setEvents(await fetchEvents());
}

beforeAll(async () => {
    vi.useFakeTimers({ now: new Date('2026-11-30T12:00:00'), toFake: ['Date'] });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    cms = await import('../documents.js');
    eventsData = await import('../../data/events.js');
    ({ AppRoutes } = await import('../../App.jsx'));
    await loadEvents(eventRows);

    const rules = cms.getDocument('data/competition-rules').roots.COMPETITION_RULES;
    ids = [
        '/', '/events', '/events/search', '/recommend', '/resources', '/resources/search', '/resources/events/themes',
        '/resources/student-leadership', '/resources/leadership-support', '/resources/national-officers', '/calendar', '/help',
        '/settings', '/privacy', '/terms', '/resources/programs/forward-to-fifty', '/resources/programs/awards-scholarships',
        '/resources/programs/leadership-program', '/resources/programs/national-service-project', '/resources/programs/achievement-program',
        '/resources/national-conference/2026', '/resources/national-conference/2027', '/not-a-page',
        ...cms.getDocument('data/help').roots.HELP_ARTICLES.map((a) => `/help/article/${a.id}`),
        ...rules.flatMap((c) => [`/resources/competition-rules/${c.id}`, ...(c.topics || []).map((t) => `/resources/competition-rules/${c.id}/${t.id}`)]),
        ...cms.getDocument('data/competition-requirements').roots.COMPETITION_REQUIREMENTS.map((r) => `/resources/competition-requirements/${r.id}`),
        ...Object.keys(cms.getDocument('data/conference-info').roots.CONFERENCE_CONTENT).map((id) => `/resources/national-conference/${id}`),
        ...Object.keys(cms.getDocument('data/conference-2026').roots.CONFERENCE_2026).map((id) => `/resources/national-conference/2026/${id}`),
        ...Object.keys(cms.getDocument('data/about-tsa').roots.ABOUT_TSA_CONTENT).map((id) => `/resources/about/${id}`),
        ...eventRows.flatMap((e) => [`/events/${e.id}`, `/resources/events/${e.id}`]),
    ];
}, 60000);

afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('content on every page', () => {
    it('renders every page with the built-in content', () => {
        expect(ids.length).toBeGreaterThan(90);
        for (const path of ids) expect(render(path).length, path).toBeGreaterThan(400);
    });

    it('shows published text on every page, with no unlisted hardcoded text', () => {
        const bodies = Object.fromEntries(cms.DOCUMENTS.map((d) => [d.key, d.media ? cms.bundledBody(d.key) : d.key.startsWith('ui/') ? tagAll(cms.bundledBody(d.key)) : tag(cms.bundledBody(d.key), '')]));
        for (const key of ['legal/privacy', 'legal/terms']) bodies[key].doc.body = bodies[key].doc.body.split('\n').map((line) => (line ? line.replace(/^(## |> |- )?/, (p) => p + TAG) : line)).join('\n');
        expect(cms.applyDocuments(bodies, [], options).rejected).toEqual([]);

        const uncovered = new Map();
        for (const path of ids) {
            const html = render(path).replace(/<svg[\s\S]*?<\/svg>/g, '');
            expect(html.length, path).toBeGreaterThan(400);
            const texts = [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/(?:aria-label|placeholder|alt|title|data-tip)="([^"]+)"/g)].map((m) => m[1].trim());
            for (const text of texts) {
                if (/[A-Za-z]{2,}/.test(text) && !text.includes(TAG) && !EXCEPTIONS.some(([pattern]) => pattern.test(text))) uncovered.set(text, path);
            }
        }
        // Competition records come from the events table, not from documents.
        const fromRecords = new Set(eventRows.flatMap((row) => Object.values(row).filter((v) => typeof v === 'string').flatMap((v) => [v, ...v.split(';').map((s) => s.split('|')[0].trim())])));
        const missing = [...uncovered].filter(([text]) => !fromRecords.has(text.replace(/&amp;/g, '&')) && !/^(chapter|state|Individual|\d)/.test(text));
        cms.applyDocuments({}, cms.DOCUMENTS.map((d) => d.key), options);
        expect(missing).toEqual([]);
    });
});

describe('remote updates reach the running app without a rebuild', () => {
    afterAll(() => cms.applyDocuments({}, cms.DOCUMENTS.map((d) => d.key), options));

    const changed = (key, change) => {
        const body = cms.bundledBody(key);
        change(body);
        expect(cms.applyDocuments({ [key]: body }, [], options)).toEqual({ applied: [key], rejected: [] });
    };

    it('text', () => {
        changed('ui/settings', (b) => { b.copy[Object.entries(b.copy).find(([, v]) => v === 'Send Feedback')[0]] = 'Remote heading 123'; });
        expect(render('/settings')).toContain('Remote heading 123');
    });

    it('an outside link', () => {
        changed('data/links', (b) => { b.LINKS.tsaStore = 'https://example.org/store-2'; });
        expect(render('/resources')).toContain('href="https://example.org/store-2"');
    });

    it('images, and a new upload has a new address so no stale copy can show', () => {
        const url = `${SUPABASE}/storage/v1/object/public/cms-media/home-9f8e7d.webp`;
        changed('media/app', (b) => { b.MEDIA.slots.homeOfficers = url; b.MEDIA.officers = { president: url.replace('home', 'president') }; });
        expect(render('/')).toContain(`src="${url}"`);
        expect(render('/resources/national-officers')).toContain(url.replace('home', 'president'));
    });

    it('officer changes appear in both places that list officers', () => {
        changed('data/national-officers', (b) => { b.NATIONAL_OFFICERS[0].name = 'Synthetic Officer'; });
        expect(render('/resources/national-officers')).toContain('Synthetic Officer');
        expect(render('/resources/national-conference/2026/overview')).toContain('Synthetic Officer');
    });

    it('a new help article, a reordered list and formatted text', () => {
        changed('data/help', (b) => {
            b.HELP_ARTICLES.unshift({ ...b.HELP_ARTICLES[0], id: 'synthetic-article', title: 'Synthetic article', sections: [{ heading: 'H', paragraphs: ['Read **this** and [that](https://example.org/that).'] }] });
        });
        const html = render('/help/article/synthetic-article');
        expect(html).toContain('<strong>this</strong>');
        expect(html).toContain('href="https://example.org/that"');
    });

    it('a legal document with new headings, lists and links', () => {
        changed('legal/privacy', (b) => { b.doc.body += '\n\n## Synthetic section\n\n- one\n- two\n\nSee [our terms](/terms).'; b.doc.updated = 'Last updated January 2027'; });
        const html = render('/privacy');
        expect(html).toContain('<h2 class="doc-h2">Synthetic section</h2>');
        expect(html).toContain('<li class="doc-p">two</li>');
        expect(html).toContain('href="/terms"');
        expect(html).toContain('Last updated January 2027');
    });
});
