import { request, requestBinary } from './http.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

// The web app's export dialog stops at 90 minutes.
const MAX_EXTRA_MINUTES = 90;

/**
 * Options for POST `/sessions/:id/workout/export` (mirrors the web app export dialog).
 *
 * @typedef {object} WorkoutExportOptions
 * @property {'FIT'|'MRC'|'ZWO'|'ERG'} [fileType] - defaults to `"FIT"`
 * @property {number} [extraTimeBeforeWarmUp] - whole minutes added before the warm-up, 0-90 (default `0`)
 * @property {number} [extraTimeBeforeMainSet] - whole minutes inserted between warm-up and main set, 0-90 (default `0`)
 * @property {number} [extraTimeAfterMainSet] - whole minutes appended after the main set, 0-90 (default `0`)
 * @property {boolean} [exportHrForLowIntensity] - default `true`
 * @property {'POWER'|'HR'|'PACE'} [metric] - default `"PACE"`
 */

/**
 * Geographic location attached to a pushed workout.
 *
 * @typedef {object} Location
 * @property {number} latitude
 * @property {number} longitude
 * @property {string} name - human-readable label, e.g. `"HOME"`
 */

/**
 * Build a `pushWorkout(sessionId, vendorName, location)` function bound to the given client config.
 *
 * The API answers with an empty success even when the vendor is not connected,
 * so a resolved promise does not prove the workout arrived.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number, vendorName: string, location: Location) => Promise<void>} pushes a session to a connected third-party vendor (e.g. `"GARMIN"`)
 */
export function pushWorkout(config) {
    return async function pushWorkoutFn(sessionId, vendorName, location) {
        if (!sessionId || !vendorName) {
            throw new Error('pushWorkout requires (sessionId, vendorName, location).');
        }
        if (!location || location.latitude == null || location.longitude == null || !location.name) {
            throw new Error('pushWorkout requires `location: { latitude, longitude, name }`.');
        }
        await request('/athletesvcs/athlete/sessions/pushworkout', {
            method: 'POST',
            token: config.token,
            baseUrl: config.baseUrl,
            fetchImpl: config.fetchImpl,
            body: {
                memberId: config.athleteId,
                sessionId,
                vendorName,
                latitude: location.latitude,
                longitude: location.longitude,
                location: location.name,
            },
        });
    };
}

/** @typedef {{ arrayBuffer: ArrayBuffer, contentType: string, contentDisposition: string | null }} BinaryResponse */

/**
 * Build an `exportWorkout(sessionId, options)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number, options?: WorkoutExportOptions) => Promise<BinaryResponse>} downloads the exported workout file (e.g. FIT)
 */
export function exportWorkout(config) {
    return async function exportWorkoutFn(sessionId, options = {}) {
        if (sessionId == null || sessionId === '') {
            throw new Error('exportWorkout requires a sessionId.');
        }

        const body = {
            prefExportFileType: options.fileType ?? 'FIT',
            defaultPrependWUTime: extraMinutes(options, 'extraTimeBeforeWarmUp'),
            defaultWUMSInsertTime: extraMinutes(options, 'extraTimeBeforeMainSet'),
            defaultAppendMSTime: extraMinutes(options, 'extraTimeAfterMainSet'),
            exportHrForLowIntensity: options.exportHrForLowIntensity ?? true,
            prefIntensityMetric: options.metric ?? 'PACE',
        };

        return requestBinary(
            `/athletesvcs/athlete/sessions/${encodeURIComponent(String(sessionId))}/workout/export`,
            {
                method: 'POST',
                token: config.token,
                baseUrl: config.baseUrl,
                fetchImpl: config.fetchImpl,
                body,
            }
        );
    };
}

function extraMinutes(options, name) {
    const value = options[name] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > MAX_EXTRA_MINUTES) {
        throw new Error(
            `exportWorkout: \`${name}\` is in minutes and must be a whole number from 0 to ${MAX_EXTRA_MINUTES}, got ${value}.`
        );
    }
    return value;
}
