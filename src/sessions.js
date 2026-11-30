import { get, responseOf } from './envelope.js';
import { toIsoDate, toIsoRange } from './format.js';
import { request, requestBinary } from './http.js';
import { parseZwo } from './zwo.js';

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

/**
 * Saved export settings for a session.
 *
 * @typedef {object} ExportPreferences
 * @property {WorkoutExportOptions} exportOptions - the saved settings, ready to pass to `exportWorkout`. Unset ones are left out
 * @property {string|null} prefExportFileType
 * @property {string|null} prefIntensityMetric
 * @property {number|null} defaultPrependWUTime
 * @property {number|null} defaultWUMSInsertTime
 * @property {number|null} defaultAppendMSTime
 * @property {boolean|null} exportHrForLowIntensity
 * @property {boolean|null} autoPushToGarmin
 * @property {boolean|null} autoPushToZwift
 * @property {boolean|null} autoPushToWahoo
 * @property {boolean|null} autoPushToCoros
 * @property {boolean|null} autoPushToDevice
 * @property {number|null} poolLength - swim
 * @property {string|null} poolUnits - swim
 */

/**
 * Whether a session's workout can be downloaded or pushed to a device.
 *
 * @typedef {object} WorkoutAvailability
 * @property {boolean} isWorkoutDownloadAllowed
 * @property {boolean} isWorkoutPushAllowed
 * @property {string|null} workoutDownloadErrorMessage - why download is not allowed
 * @property {string|null} pushDownloadErrorMessage - why push is not allowed
 * @property {any} workoutPushVendors
 * @property {any} connectedVendorsEligibleForWorkoutPush
 */

/**
 * @typedef {object} SessionXp
 * @property {number} sessionId
 * @property {string} sessionType
 * @property {string} sessionZoneLabel
 * @property {number} date - epoch milliseconds
 * @property {number} attainedXp
 * @property {number} maxXp
 */

/**
 * Experience points, as the API returns them.
 *
 * @typedef {object} XpScore
 * @property {string} levelCategory
 * @property {number} levelNumber
 * @property {number} tillDateAttainedXp
 * @property {number} tillDateMaxXp
 * @property {number} dateModified - epoch milliseconds
 * @property {{ attained_xp: number, max_xp: number, sessionXp: SessionXp[]|null }|null} dayScore - set when only a start date is asked for
 * @property {Array<{ weekStart: number, weekEnd: number, attained_xp: number, max_xp: number, days: Array<{ attained_xp: number, max_xp: number, sessionXp: SessionXp[]|null }> }|null>|null} week - set for a range. Entries can be `null`, and the `date` of a day repeats the week start, so read dates from `sessionXp`
 */

const EXPORT_OPTION_FIELDS = {
    fileType: 'prefExportFileType',
    metric: 'prefIntensityMetric',
    extraTimeBeforeWarmUp: 'defaultPrependWUTime',
    extraTimeBeforeMainSet: 'defaultWUMSInsertTime',
    extraTimeAfterMainSet: 'defaultAppendMSTime',
    exportHrForLowIntensity: 'exportHrForLowIntensity',
};

/**
 * Build a `sessions.exportPreferences(sessionId)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number) => Promise<ExportPreferences|null>} fetches the saved export settings. Every field is `null` for a session without any
 */
export function exportPreferences(config) {
    return async function exportPreferencesFn(sessionId) {
        if (!sessionId) throw new Error('sessions.exportPreferences requires a `sessionId`.');
        const path =
            `/athletesvcs/athlete/workout-preferences/${encodeURIComponent(config.athleteId)}` +
            `/session/${encodeURIComponent(sessionId)}`;

        const preferences = responseOf(await get(config, path));
        if (!preferences) return null;

        const exportOptions = {};
        for (const [option, field] of Object.entries(EXPORT_OPTION_FIELDS)) {
            if (preferences[field] != null) exportOptions[option] = preferences[field];
        }
        return { ...preferences, exportOptions };
    };
}

/**
 * Build a `sessions.availability(sessionId)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number) => Promise<WorkoutAvailability>} fetches download and push permissions
 */
export function workoutAvailability(config) {
    return async function workoutAvailabilityFn(sessionId) {
        if (!sessionId) throw new Error('sessions.availability requires a `sessionId`.');

        // Answers with a bare object, with the two flags as strings.
        const result = await get(config, `/athletesvcs/athlete/sessions/${encodeURIComponent(sessionId)}/workouts`);
        return {
            ...result,
            isWorkoutDownloadAllowed: String(result?.isWorkoutDownloadAllowed) === 'true',
            isWorkoutPushAllowed: String(result?.isWorkoutPushAllowed) === 'true',
        };
    };
}

/**
 * Build a `sessions.profile(sessionId)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number) => Promise<import('./zwo.js').WorkoutProfile>} fetches the steps of a workout, read from its ZWO export
 */
export function workoutProfile(config) {
    const download = exportWorkout(config);

    return async function workoutProfileFn(sessionId) {
        if (!sessionId) throw new Error('sessions.profile requires a `sessionId`.');
        const { arrayBuffer } = await download(sessionId, { fileType: 'ZWO' });
        return parseZwo(new TextDecoder().decode(arrayBuffer));
    };
}

/**
 * Build a `sessions.xp(from, to)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(from: string, to?: string) => Promise<XpScore|null>} fetches experience points for a range, or for one day when `to` is left out
 */
export function experiencePoints(config) {
    return async function experiencePointsFn(from, to) {
        let query;
        if (to === undefined) {
            query = `startDate=${toIsoDate(from)}`;
        } else {
            const range = toIsoRange(from, to);
            query = `startDate=${range.from}&endDate=${range.to}`;
        }

        return responseOf(await get(config, `/athletesvcs/athlete/sessions/xp-score?${query}`));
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
