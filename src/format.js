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

/**
 * Shift a date by a number of calendar days.
 *
 * @param {string} date - `YYYY-MM-DD` or `MM/DD/YYYY`
 * @param {number} days - may be negative
 * @returns {string} `YYYY-MM-DD`
 */
export function addDays(date, days) {
    const shifted = toUtc(date);
    shifted.setUTCDate(shifted.getUTCDate() + days);
    return shifted.toISOString().slice(0, 10);
}

/**
 * The Monday that starts the training week containing `date`.
 *
 * @param {string} date - `YYYY-MM-DD` or `MM/DD/YYYY`
 * @returns {string} `YYYY-MM-DD`
 */
export function startOfWeek(date) {
    // `getUTCDay` counts from Sunday, so shift to count from Monday.
    return addDays(date, -((toUtc(date).getUTCDay() + 6) % 7));
}

/**
 * Convert a date range to ISO dates, rejecting one that runs backwards.
 *
 * @param {string} from - first day, `YYYY-MM-DD` or `MM/DD/YYYY`
 * @param {string} to - last day, same formats
 * @returns {{ from: string, to: string }}
 */
export function toIsoRange(from, to) {
    const range = { from: toIsoDate(from), to: toIsoDate(to) };
    if (range.from > range.to) {
        throw new Error(`Invalid date range: ${range.from} is after ${range.to}.`);
    }
    return range;
}

function toUtc(date) {
    return new Date(`${toIsoDate(date)}T00:00:00Z`);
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
