import { enveloped, get, responseOf } from './envelope.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

const SWIM_UNITS = ['yards', 'meters'];
const RUN_UNITS = ['miles', 'kms'];
const SPORTS = ['swim', 'bike', 'run'];

/**
 * Conditions to compute training intensities for. All five are required: the
 * API answers with meaningless values when conditions are missing or are in
 * the wrong unit.
 *
 * @typedef {object} IntensityOptions
 * @property {'yards'|'meters'} swimUnits
 * @property {'miles'|'kms'} runUnits
 * @property {number} temperature - °C for athletes on the metric system. The web app sends °F for the standard system
 * @property {number} humidity - relative humidity, 0-100
 * @property {number} elevation - altitude. The web app limits it to 2100 for the metric system, 7000 for standard
 */

/**
 * One training zone. `pace` and `power` are the base values; the `then...`
 * fields are adjusted for the conditions asked about. Unused fields are `null`.
 *
 * @typedef {object} IntensityZone
 * @property {string} zoneType - `"z1"` to `"z6"`
 * @property {string} zoneLabel
 * @property {string} zoneNumber
 * @property {string} rpe
 * @property {string|null} hr
 * @property {string|null} pace
 * @property {string|null} paceRange
 * @property {string|null} thenPace
 * @property {string|null} power
 * @property {string|null} powerRange
 * @property {string|null} thenPower
 * @property {string|null} thenPowerRange
 */

/**
 * @typedef {object} Intensities
 * @property {IntensityZone[]} swim
 * @property {IntensityZone[]} bike
 * @property {IntensityZone[]} run
 */

/**
 * A past threshold assessment. Further fields depend on the sport, such as
 * `swim400time` (swim), `thresholdPower` (bike) or `thresholdPace` (run).
 *
 * @typedef {Record<string, any> & {
 *   id: number,
 *   assessmentDate: string,
 *   assessmentType: string|null,
 *   currentWeight: number,
 * }} Assessment
 */

/**
 * Build a `performance.intensities(options)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(options: IntensityOptions) => Promise<Intensities|null>} computes swim, bike and run zones
 */
export function intensities(config) {
    return async function intensitiesFn(options = {}) {
        const { swimUnits, runUnits, temperature, humidity, elevation } = options;
        oneOf('performance.intensities', 'swimUnits', swimUnits, SWIM_UNITS);
        oneOf('performance.intensities', 'runUnits', runUnits, RUN_UNITS);
        for (const [name, value] of Object.entries({ temperature, humidity, elevation })) {
            if (!Number.isFinite(value)) {
                throw new Error(`performance.intensities: \`${name}\` must be a number, got ${JSON.stringify(value)}.`);
            }
        }

        const result = await enveloped(config, '/athletesvcs/athlete/ti/get', {
            athleteId: config.athleteId,
            swimUnits,
            runUnits,
            temperature,
            humidity,
            elevation,
        });
        return responseOf(result);
    };
}

/**
 * Build a `performance.history(sport)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sport: 'swim'|'bike'|'run') => Promise<Assessment[]>} lists past assessments for one sport
 */
export function assessmentHistory(config) {
    return async function assessmentHistoryFn(sport) {
        oneOf('performance.history', 'sport', sport, SPORTS);

        // Swim has its own endpoint, with different field names.
        const result = sport === 'swim'
            ? await get(config, `/athletesvcs/member/${encodeURIComponent(config.athleteId)}/threshold-history/swim`)
            : await enveloped(config, '/athletesvcs/athlete/assess/past', {
                athleteId: config.athleteId,
                sessionType: sport,
            });
        return responseOf(result) ?? [];
    };
}

function oneOf(method, name, value, allowed) {
    if (!allowed.includes(value)) {
        const choices = allowed.map((choice) => `"${choice}"`).join(', ');
        throw new Error(`${method}: \`${name}\` must be one of ${choices}, got ${JSON.stringify(value)}.`);
    }
}
