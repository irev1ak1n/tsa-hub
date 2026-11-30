// A small, safe formatting language for long documents: headings, paragraphs,
// bulleted and numbered lists, notes, bold, italic and links. It is parsed into
// data and rendered as React elements. No HTML is ever accepted or produced from
// the text, so a document cannot inject markup or script.
//
//   ## Heading          ### Smaller heading
//   - list item         1. numbered item
//   > note
//   **bold**   *italic*   [link text](https://example.org)
//
// Blocks are separated by a blank line. A backslash keeps the next character
// as it is.

import { isSafeContentUrl } from './validate.js';

export function parseInline(text) {
    const out = [];
    let plain = '';
    const flush = () => { if (plain) out.push({ type: 'text', text: plain }); plain = ''; };
    let i = 0;
    while (i < text.length) {
        const rest = text.slice(i);
        if (rest[0] === '\\' && rest.length > 1 && '*[]()\\'.includes(rest[1])) { plain += rest[1]; i += 2; continue; }
        let m = /^\*\*([\s\S]+?)\*\*/.exec(rest);
        if (m) { flush(); out.push({ type: 'bold', children: parseInline(m[1]) }); i += m[0].length; continue; }
        m = /^\*(?![\s*])([^*]+?)\*/.exec(rest);
        if (m) { flush(); out.push({ type: 'italic', children: parseInline(m[1]) }); i += m[0].length; continue; }
        m = /^\[([^\]]+)\]\(([^()\s]+)\)/.exec(rest);
        if (m) {
            flush();
            // An unsafe address is shown as plain text, never as a link.
            if (isSafeContentUrl(m[2]) && !m[2].startsWith('asset:')) out.push({ type: 'link', href: m[2], children: parseInline(m[1]) });
            else out.push({ type: 'text', text: m[1] });
            i += m[0].length;
            continue;
        }
        plain += rest[0];
        i += 1;
    }
    flush();
    return out;
}

export function parseRichText(source) {
    const blocks = [];
    for (const chunk of String(source || '').replace(/\r\n/g, '\n').split(/\n{2,}/)) {
        const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
        let paragraph = [];
        let list = null;
        const endParagraph = () => {
            if (paragraph.length) blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) });
            paragraph = [];
        };
        const endList = () => { if (list) blocks.push(list); list = null; };
        for (const line of lines) {
            const heading = /^(#{2,3})\s+(.*)$/.exec(line);
            const bullet = /^[-•]\s+(.*)$/.exec(line);
            const numbered = /^\d+\.\s+(.*)$/.exec(line);
            const note = /^>\s?(.*)$/.exec(line);
            if (heading) {
                endParagraph(); endList();
                blocks.push({ type: 'heading', level: heading[1].length, children: parseInline(heading[2]) });
            } else if (bullet || numbered) {
                endParagraph();
                const ordered = !!numbered;
                if (!list || list.ordered !== ordered) { endList(); list = { type: 'list', ordered, items: [] }; }
                list.items.push(parseInline((bullet || numbered)[1]));
            } else if (note) {
                endParagraph(); endList();
                blocks.push({ type: 'note', children: parseInline(note[1]) });
            } else if (list) {
                list.items[list.items.length - 1].push(...parseInline(` ${line}`));
            } else {
                paragraph.push(line);
            }
        }
        endParagraph();
        endList();
    }
    return blocks;
}
