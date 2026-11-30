// Time until just after the next local midnight. Built from calendar fields, so
// a daylight saving change does not shift it into the wrong day.
export function msUntilNextDay(date) {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 1);
    return Math.max(1000, next.getTime() - date.getTime());
}
