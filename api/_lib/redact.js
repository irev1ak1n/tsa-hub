// Removes contact details from free text before it is stored or emailed. This is
// data minimization, not anonymization: names, schools and street addresses
// cannot be recognized reliably and pass through.

// TSA's own published addresses are kept, so a report such as "this contact
// address is wrong" still makes sense.
const KEPT_DOMAIN = /@(?:[a-z0-9-]+\.)*tsaweb\.org$/i;

// Bounded repeats keep matching fast on hostile input.
const EMAIL = /[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}/gi;
// North American numbers, with or without +1, brackets or separators.
const PHONE = /(?<![\w+])(?:\+?1[\s.-]?)?(?:\(\d{3}\)[\s.-]?|\d{3}[\s.-]?)\d{3}[\s.-]?\d{4}(?!\w)/g;
// Other international numbers written with a leading +.
const INTL_PHONE = /(?<!\w)\+\d(?:[\s.-]?\d){7,14}(?!\w)/g;
// Social handles: an @ that starts a word.
const HANDLE = /(?<![\w.%+@/-])@[a-z0-9_][a-z0-9_.]{1,29}(?<!\.)/gi;

export function redactContactDetails(text) {
    return String(text)
        .replace(EMAIL, (match) => (KEPT_DOMAIN.test(match) ? match : '[email removed]'))
        .replace(PHONE, '[phone removed]')
        .replace(INTL_PHONE, '[phone removed]')
        .replace(HANDLE, '[username removed]');
}
