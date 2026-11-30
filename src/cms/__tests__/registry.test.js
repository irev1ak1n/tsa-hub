import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../services/supabase.js', () => ({ supabase: {} }));

const { DOCUMENTS, bundledBody, currentBody, validateDocument, applyDocuments } = await import('../documents.js');

const SUPABASE = 'https://project.supabase.co';
const options = { supabaseUrl: SUPABASE };
const allKeys = DOCUMENTS.map((d) => d.key);

afterEach(() => applyDocuments({}, allKeys, options));

describe('every registered document', () => {
    it('has a unique stable key, a group and a title', () => {
        expect(new Set(allKeys).size).toBe(allKeys.length);
        for (const d of DOCUMENTS) {
            expect(d.key).toMatch(/^(ui|data|legal|media)\/[a-z0-9-]+$/);
            expect(d.group && d.title, d.key).toBeTruthy();
        }
    });

    it('is plain JSON that matches its own template', () => {
        for (const key of allKeys) {
            const body = bundledBody(key);
            expect(JSON.parse(JSON.stringify(body))).toEqual(body);
            expect(validateDocument(key, body, options), key).toEqual([]);
        }
    });

    it('stores no build-specific file address', () => {
        for (const key of allKeys) expect(JSON.stringify(bundledBody(key)), key).not.toMatch(/\/src\/assets\/|\/assets\/[\w-]+-[\w-]{8}\./);
    });

    it('is unchanged after applying its own bundled content', () => {
        applyDocuments(Object.fromEntries(allKeys.map((k) => [k, bundledBody(k)])), [], options);
        for (const key of allKeys) expect(currentBody(key), key).toEqual(bundledBody(key));
    });
});
