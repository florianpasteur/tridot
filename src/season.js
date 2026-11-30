import { get } from './envelope.js';
import { toIsoRange } from './format.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

/**
 * A training phase, or a gap between phases.
 *
 * @typedef {object} Phase
 * @property {number|null} phaseId - `null` for a gap. Ids change when the plan is rebuilt
 * @property {string} raceStartDate - first day, `YYYY-MM-DD 00:00:00.000`
 * @property {string} raceEndDate - last day, same format
 * @property {string|null} phaseType - e.g. `"devel"`
 * @property {string|null} phaseStatus - e.g. `"Active"` or `"InProgress"`
 * @property {string|null} duration - length, as a string
 * @property {string|null} raceType
 * @property {string|null} raceName
 */

/**
 * Build a `season.phases(from, to)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(from: string, to: string) => Promise<Phase[]>} lists the phases that overlap the range
 */
export function seasonPhases(config) {
    return async function seasonPhasesFn(from, to) {
        const range = toIsoRange(from, to);
        const path =
            `/athletesvcs/training-phase/phases-for-date-range` +
            `?memberId=${encodeURIComponent(config.athleteId)}` +
            `&startDate=${range.from}&endDate=${range.to}`;

        // Answers with a bare array, without the usual `body.response` wrapper.
        return (await get(config, path)) ?? [];
    };
}
