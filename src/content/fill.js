// Puts values into an editable sentence: fill('View on {0}', ['National TSA']).
// A placeholder an editor removed is simply not shown; unknown ones stay as typed.
export function fill(pattern, values) {
    return String(pattern).replace(/\{(\d+)\}/g, (whole, i) => (Number(i) < values.length ? String(values[i]) : whole));
}
