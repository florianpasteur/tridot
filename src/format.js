/**
 * Date and time formats expected by the Tridot API. Different endpoints
 * expect different shapes, so callers can pass whichever they have.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const CLOCK_TIME = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*([AaPp][Mm])$/;

/**
 * Format a date as `YYYY-MM-DD`, the shape used in query strings.
 *
 * @param {string} date - `YYYY-MM-DD` or `MM/DD/YYYY`
 * @returns {string}
 */
export function toIsoDate(date) {
    const { year, month, day } = parseDate(date);
    return `${year}-${month}-${day}`;
}

/**
 * Format a date as `MM/DD/YYYY`, the shape used by schedule writes.
 *
 * @param {string} date - `YYYY-MM-DD` or `MM/DD/YYYY`
 * @returns {string}
 */
export function toUsDate(date) {
    const { year, month, day } = parseDate(date);
    return `${month}/${day}/${year}`;
}

/**
 * Format a 12-hour clock time without a space, e.g. `"6:00AM"`. The API
 * rejects `"6:00 AM"`.
 *
 * @param {string} time - e.g. `"6:00 AM"`, `"06:00am"` or `"6:00AM"`
 * @returns {string}
 */
export function toApiTime(time) {
    const match = typeof time === 'string' ? CLOCK_TIME.exec(time.trim()) : null;
    if (!match) {
        throw new Error(`Invalid time ${JSON.stringify(time)}: expected a 12-hour time such as "6:00 AM".`);
    }
    const [, hours, minutes, period] = match;
    return `${Number(hours)}:${minutes}${period.toUpperCase()}`;
}

function parseDate(date) {
    const text = typeof date === 'string' ? date.trim() : '';
    const iso = ISO_DATE.exec(text);
    const us = US_DATE.exec(text);
    if (iso || us) {
        const [year, month, day] = iso
            ? [iso[1], iso[2], iso[3]]
            : [us[3], us[1].padStart(2, '0'), us[2].padStart(2, '0')];

        // `Date` rolls impossible days over (02/30 becomes 03/02), so compare.
        const check = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
        if (check.getUTCMonth() === Number(month) - 1 && check.getUTCDate() === Number(day)) {
            return { year, month, day };
        }
    }
    throw new Error(`Invalid date ${JSON.stringify(date)}: expected "YYYY-MM-DD" or "MM/DD/YYYY".`);
}
