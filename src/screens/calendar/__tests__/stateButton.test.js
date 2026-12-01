import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { US_STATES } from '../../../data/stateTsa.js';
import { STATE_ABBREVIATIONS } from '../../../data/stateAbbreviations.js';

const app = { prefs: { state: '' } };
vi.mock('../../../context/AppContext.jsx', () => ({ useApp: () => app }));

const { default: StateButton } = await import('../StateButton.jsx');

function render(state) {
    app.prefs = { state };
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(StateButton)));
}

describe('calendar state button', () => {
    it('asks for a state when none is chosen', () => {
        const html = render('');
        expect(html).toContain('<span>Choose State</span>');
        expect(html).not.toContain('aria-label');
    });

    it('shows the abbreviation of the chosen state', () => {
        const html = render('North Carolina');
        expect(html).toContain('<span>NC</span>');
        expect(html).toContain('North Carolina');
        expect(html).not.toContain('Choose State');
    });

    it('links to the state section in Resources, with the pin icon either way', () => {
        for (const state of ['', 'Texas']) {
            const html = render(state);
            expect(html).toContain('href="/resources#your-state"');
            expect(html).toContain('<svg');
        }
    });

    it('has an abbreviation for every state that can be chosen', () => {
        expect(US_STATES.filter((s) => !/^[A-Z]{2}$/.test(STATE_ABBREVIATIONS[s] || ''))).toEqual([]);
    });

    it('falls back to the prompt for a saved value that is not a state', () => {
        expect(render('Atlantis')).toContain('<span>Choose State</span>');
    });
});
