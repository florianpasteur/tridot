/**
 * A reader for the ZWO workout files that Tridot exports. It covers that
 * format only and is not a general XML parser.
 */

const TAG = /<(\/?)([A-Za-z_][\w.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTRIBUTE = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITY = /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g;
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * A text cue shown during a segment.
 *
 * @typedef {object} WorkoutMessage
 * @property {string} text
 * @property {number|null} offsetSeconds - time into the segment, when given
 */

/**
 * One step of a workout. A number is `null` when the file does not give it.
 *
 * @typedef {object} WorkoutSegment
 * @property {string} type - element name, e.g. `"SteadyState"`
 * @property {number|null} durationSeconds
 * @property {number|null} distance - in the unit of the file (swim)
 * @property {number|null} power - fraction of `ftp` (bike and run)
 * @property {number|null} zone - training zone (swim)
 * @property {number|null} cadence - bike
 * @property {WorkoutMessage[]} messages
 * @property {Record<string, string>} attributes - every attribute, as written
 */

/**
 * @typedef {object} WorkoutProfile
 * @property {string|null} sport - e.g. `"bike"`, `"run"` or `"swim"`
 * @property {string|null} name
 * @property {string|null} description
 * @property {number|null} ftp - threshold power that `power` is relative to
 * @property {WorkoutSegment[]} segments - in workout order
 */

/**
 * Parse a ZWO workout file.
 *
 * @param {string} xml - contents of the file
 * @returns {WorkoutProfile}
 */
export function parseZwo(xml) {
    const text = String(xml).replace(/<!--[\s\S]*?-->/g, '');
    if (!/<workout_file[\s>]/.test(text)) {
        throw new Error('parseZwo: not a ZWO workout file.');
    }

    const workout = /<workout(?:\s[^>]*)?>([\s\S]*)<\/workout>/.exec(text);
    // Read the header fields outside the steps.
    const header = workout ? text.replace(workout[0], '') : text;

    return {
        sport: elementText(header, 'sportType'),
        name: elementText(header, 'name'),
        description: elementText(header, 'description'),
        ftp: toNumber(elementText(header, 'ftpOverride')),
        segments: workout ? readSegments(workout[1]) : [],
    };
}

function readSegments(body) {
    const segments = [];
    let depth = 0;

    for (const [, closing, name, rawAttributes, selfClosing] of body.matchAll(TAG)) {
        if (closing) {
            depth -= 1;
            continue;
        }

        const attributes = readAttributes(rawAttributes);
        if (depth === 0) {
            segments.push({
                type: name,
                durationSeconds: toNumber(attributes.Duration),
                distance: toNumber(attributes.Distance),
                power: toNumber(attributes.Power),
                zone: toNumber(attributes.Zone),
                cadence: toNumber(attributes.Cadence),
                messages: [],
                attributes,
            });
        } else if (name.toLowerCase() === 'textevent') {
            segments.at(-1).messages.push({
                text: attributes.message ?? '',
                offsetSeconds: toNumber(attributes.timeoffset),
            });
        }

        if (!selfClosing) depth += 1;
    }

    return segments;
}

function readAttributes(source) {
    const attributes = {};
    for (const [, name, doubleQuoted, singleQuoted] of source.matchAll(ATTRIBUTE)) {
        attributes[name] = decode(doubleQuoted ?? singleQuoted);
    }
    return attributes;
}

function elementText(xml, name) {
    const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
    const value = match ? decode(match[1]).trim() : '';
    return value || null;
}

function decode(value) {
    return value.replace(ENTITY, (whole, entity) => {
        if (entity[0] !== '#') return NAMED_ENTITIES[entity];
        const code = entity[1] === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
}

function toNumber(value) {
    if (value === undefined || value === null || value.trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}
