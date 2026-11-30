// The competition catalogue is edited here and published into the events table
// the app already reads.

import { isSafeContentUrl } from '../cms/validate.js';

// column, label, kind
export const COMPETITION_FIELDS = [
    ['id', 'ID (fixed)', 'fixed'], ['name', 'Name', 'short'], ['division', 'Division', 'division'], ['category', 'Category', 'category'],
    ['overview', 'Description', 'long'], ['season', 'Season', 'short'], ['theme', 'Theme or problem', 'long'],
    ['theme_url', 'Theme documents (one per line: Label|https://address)', 'links'],
    ['eligibility_text', 'Eligibility', 'long'], ['team_size', 'Team size', 'short'], ['eligibility_per', 'Entries are counted per', 'short'],
    ['individual_ok', 'One person may enter alone', 'boolean'], ['materials', 'Materials', 'short'], ['difficulty', 'Difficulty', 'short'],
    ['cost_band', 'Cost band', 'short'], ['time_band', 'Time band', 'short'],
    ['interests', 'Interests (tag:weight; …)', 'long'], ['skills', 'Skills (tag:weight; …)', 'long'], ['careers', 'Careers (tag:weight; …)', 'long'],
    ['project_type', 'Project types (separated by ;)', 'short'], ['build_type', 'Build types (separated by ;)', 'short'], ['project_style', 'Project styles (separated by ;)', 'short'],
    ['archived', 'Hidden from the app', 'boolean'],
];

export const CATEGORY_CHOICES = ['Computing & Coding', 'Engineering & Design', 'Manufacturing & Transportation', 'Architecture & Construction', 'Digital Media', 'Communication & Leadership', 'Science & Health', 'Business & Marketing'];

export const linksToLines = (value) => String(value || '').split(';').map((s) => s.trim()).filter(Boolean).join('\n');
export const linesToLinks = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean).join(';');

export function newCompetition() {
    return Object.fromEntries(COMPETITION_FIELDS.map(([column, , kind]) => [column, kind === 'boolean' ? false : column === 'division' ? 'HS' : '']));
}

export const competitionKey = (id) => `competition/${id}`;

export function validateCompetition(row) {
    const errors = [];
    if (!/^[a-z0-9-]+$/.test(row.id || '')) errors.push('ID: use lowercase letters, numbers and hyphens.');
    if (!String(row.name || '').trim()) errors.push('Name: required.');
    if (!['HS', 'MS'].includes(row.division)) errors.push('Division: choose HS or MS.');
    for (const part of String(row.theme_url || '').split(';').map((s) => s.trim()).filter(Boolean)) {
        const url = part.includes('|') ? part.slice(part.indexOf('|') + 1).trim() : part;
        if (!url.startsWith('https://') || !isSafeContentUrl(url)) errors.push(`Theme documents: "${url}" must be a full https address.`);
    }
    for (const value of Object.values(row)) if (typeof value === 'string' && /^\s*(javascript|vbscript|data)\s*:/i.test(value)) errors.push('Script links are not allowed.');
    return errors;
}
