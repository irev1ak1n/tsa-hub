export function friendlyError(err) {
    const text = String(err?.message || err || 'Something went wrong.');
    if (/conflict/i.test(text)) return 'This draft was changed somewhere else. Reload the section to see the newer version before saving.';
    if (/not authorized|permission denied/i.test(text)) return 'This account is not allowed to do that. Sign in again with your administrator account and code.';
    if (/relation .*cms_|schema cache|Could not find the (table|function)/i.test(text)) return 'The content tables are not set up in this Supabase project yet. See docs/CMS_ARCHITECTURE.md, “Setup”.';
    if (/Failed to fetch|NetworkError/i.test(text)) return 'No connection to Supabase. Check your internet and try again.';
    return text;
}
