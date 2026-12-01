import { describe, it, expect } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// The test runner has no JSX plugin, so the pages use the classic runtime.
globalThis.React = React;
const { default: PrivacyPolicy } = await import('../PrivacyPolicy.jsx');
const { default: Terms } = await import('../Terms.jsx');

// The policies must match what the app really does and must be written in plain
// sentences. Colons, semicolons, en dashes and em dashes are deliberately not
// used in the wording.

function visibleText(Component) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Component)));
    return html
        .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

const docs = { 'Privacy Policy': visibleText(PrivacyPolicy), 'Terms and Policies': visibleText(Terms) };

describe.each(Object.entries(docs))('%s', (_name, text) => {
    it('uses no colons, semicolons, en dashes or em dashes', () => {
        expect(text).not.toMatch(/[:;–—]/);
    });

    it('has a current last-updated date', () => {
        expect(text).toContain('Last updated November 30, 2026');
    });

    it('says who runs the app, who supports it, and how to get in touch', () => {
        expect(text).toMatch(/not owned or operated by National TSA/);
        expect(text).toContain('North Carolina Technology Student Association');
        expect(text).toContain('Technology Student Association');
        expect(text).toContain('tsastudentshub@gmail.com');
    });

    it('does not mention discontinued features', () => {
        expect(text).not.toMatch(/get involved|project management|workspace|smart search|generated answer|artificial intelligence|\bAI\b/i);
    });
});

describe('Privacy Policy content', () => {
    const text = docs['Privacy Policy'];

    it('states there are no accounts and explains device storage', () => {
        expect(text).toMatch(/does not provide student registration or login/);
        expect(text).toMatch(/Administrative access is maintained separately/);
        expect(text).toMatch(/Locally Stored Information/);
        // Features and controls the app does not have must not be described.
        expect(text).not.toMatch(/checklist|project timeline|through available application settings/i);
    });

    it('names the service providers and describes feedback and reports', () => {
        for (const provider of ['Supabase', 'Vercel', 'Resend']) expect(text).toContain(provider);
        expect(text).toMatch(/hashed/);
        // Hosting providers see IP addresses and a message can identify its
        // writer, so the policy must not promise anonymity.
        expect(text).not.toMatch(/anonymous/i);
        expect(text).toMatch(/remove text resembling email addresses, telephone numbers/);
        expect(text).toMatch(/cannot guarantee/);
        expect(text).toMatch(/do not request names, email addresses/);
        expect(text).toMatch(/retained until manually removed/);
        expect(text).not.toMatch(/Contact Support form|support form/i);
    });

    it('covers under-13 users and access or deletion requests', () => {
        expect(text).toMatch(/aged 13 and older/);
        expect(text).toMatch(/under 13 should not independently submit/);
        expect(text).toMatch(/Access, Correction, and Deletion Requests/);
    });

    it('does not claim that no personal information is collected', () => {
        expect(text).not.toMatch(/collect no (personal )?information/i);
    });
});
