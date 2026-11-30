import { Fragment, createElement as h } from 'react';
import { Link } from 'react-router-dom';
import { parseInline, parseRichText } from './richText.js';

function inline(nodes) {
    return nodes.map((node, i) => {
        if (node.type === 'text') return h(Fragment, { key: i }, node.text);
        if (node.type === 'bold') return h('strong', { key: i }, inline(node.children));
        if (node.type === 'italic') return h('em', { key: i }, inline(node.children));
        if (node.href.startsWith('/')) return h(Link, { key: i, to: node.href, className: 'aw-link' }, inline(node.children));
        return h('a', { key: i, href: node.href, className: 'aw-link', target: '_blank', rel: 'noreferrer' }, inline(node.children));
    });
}

// One line of text that may carry bold, italic or links (help articles).
export function InlineText({ text }) {
    return <>{inline(parseInline(String(text ?? '')))}</>;
}

// A whole document, styled with the legal page classes. The first paragraph is
// the introduction.
export default function RichText({ source }) {
    let seenParagraph = false;
    return parseRichText(source).map((block, i) => {
        if (block.type === 'heading') return h(block.level === 2 ? 'h2' : 'h3', { key: i, className: block.level === 2 ? 'doc-h2' : 'doc-h3' }, inline(block.children));
        if (block.type === 'list') return h(block.ordered ? 'ol' : 'ul', { key: i, className: 'doc-list' }, block.items.map((item, j) => h('li', { key: j, className: 'doc-p' }, inline(item))));
        if (block.type === 'note') return h('p', { key: i, className: 'doc-note' }, inline(block.children));
        const lead = !seenParagraph && i === 0;
        seenParagraph = true;
        return h('p', { key: i, className: lead ? 'doc-lead' : 'doc-p' }, inline(block.children));
    });
}
