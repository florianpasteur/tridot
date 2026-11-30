import { enveloped, responseOf } from './envelope.js';
import { addDays, startOfWeek, toApiTime, toIsoDate, toIsoRange, toUsDate } from './format.js';
import { request } from './http.js';
import { buildSessionPayload } from './payloads.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

/**
 * Free-text fields shown on a session card.
 *
 * @typedef {object} SessionDetail
 * @property {string} [warmUp] - warm up description
 * @property {string} [mainSet] - main set description
 * @property {string} [coolDown] - cool down description
 */

/**
 * A session to schedule on the athlete's calendar.
 *
 * @typedef {object} Session
 * @property {string} name - session display name
 * @property {string} date - session date, `YYYY-MM-DD` or `MM/DD/YYYY`
 * @property {string} time - session start time, e.g. `"6:00 AM"`
 * @property {number|string} phaseId - current training phase id
 * @property {number} [durationSeconds] - planned duration in seconds (default `3600`)
 * @property {string} [sessionType] - default `"strength"`
 * @property {string} [sessionZoneLabel] - default `"STRENGTH Session"`
 * @property {string} [location] - default `"Home"`
 * @property {string} [image] - default `"images/strength-new.png"`
 * @property {SessionDetail} [sessionDetail] - warm up / main set / cool down text
 * @property {Record<string, unknown>} [overrides] - merged into the body to override any field
 */

/**
 * Result of {@link createSession}.
 *
 * @typedef {object} CreatedSession
 * @property {string} sessionId - id of the new session
 * @property {number} newlyGeneratedId - the same id as the API returns it
 * @property {string} confirmationMessage
 * @property {string} requestType
 */

/**
 * Build a `dayDetails(date)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(date: string) => Promise<any>} fetches the schedule for a single day (`YYYY-MM-DD` or `MM/DD/YYYY`)
 */
export function dayDetails(config) {
    return async function getDayDetails(date) {
        if (!date) throw new Error('dayDetails(date) requires a date string.');
        const path =
            `/athletesvcs/athlete/schedule/dayDetails` +
            `?date=${toIsoDate(date)}` +
            `&latitude=0&longitude=0`;

        const result = await request(path, {
            token: config.token,
            baseUrl: config.baseUrl,
            fetchImpl: config.fetchImpl,
        });
        return result && result.body ? result.body.response : null;
    };
}

/**
 * One calendar week.
 *
 * @typedef {object} ScheduleWeek
 * @property {string} weekStart - Monday, `MM/DD/YYYY`
 * @property {string} weekEnd - Sunday, `MM/DD/YYYY`
 * @property {string} weekNumber
 * @property {number} phaseId
 * @property {Array<{ date: string, dayName: string, sessions: Array<Record<string, any>>|null }>} days - seven days, dates as `MM/DD/YYYY`
 * @property {string} plannedTotal
 * @property {string} plannedTotalSwim
 * @property {string} plannedTotalBike
 * @property {string} plannedTotalRun
 * @property {string} plannedTotalOther
 */

/**
 * @typedef {Record<string, any> & { weeks: ScheduleWeek[] }} ScheduleRange
 */

/**
 * Time in one training zone over a week, as `HH:MM` strings.
 *
 * @typedef {object} ZoneWorkload
 * @property {string} zoneLevel - e.g. `"Z1"`
 * @property {string} zoneName - e.g. `"EASY"`
 * @property {string} prescribed
 * @property {string} actual
 * @property {number} prescribedPercent
 * @property {number} actualPercent
 */

/**
 * @typedef {object} SportWorkload
 * @property {string} planned - `HH:MM`
 * @property {string} actual - `HH:MM`
 * @property {ZoneWorkload[]|null} zones - `null` for `other`
 */

/**
 * Planned and completed training for one week.
 *
 * @typedef {object} WeekWorkload
 * @property {string} weekStart - `YYYY-MM-DD 00:00:00.000`
 * @property {string} weekEnd - same format
 * @property {number} weekNumber
 * @property {string} totalPlannedTime - `HH:MM`
 * @property {string} totalActualTime - `HH:MM`
 * @property {number} achievements
 * @property {SportWorkload} swim
 * @property {SportWorkload} bike
 * @property {SportWorkload} run
 * @property {SportWorkload} other
 */

/**
 * Build a `schedule.range(from, to)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(from: string, to: string) => Promise<ScheduleRange|null>} fetches every Monday-to-Sunday week that overlaps the range
 */
export function scheduleRange(config) {
    return async function scheduleRangeFn(from, to) {
        const range = toIsoRange(from, to);

        // The API returns the weeks that start on or after `fromDate` and
        // before `toDate`, so widen both ends to keep partly covered weeks.
        const result = await enveloped(config, '/athletesvcs/athlete/schedule/multiweek', {
            athleteId: config.athleteId,
            fromDate: toUsDate(startOfWeek(range.from)),
            toDate: toUsDate(addDays(range.to, 1)),
        });
        return responseOf(result);
    };
}

/**
 * Build a `schedule.weekWorkload(date)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(date: string) => Promise<WeekWorkload|null>} fetches the workload of the Monday-to-Sunday week containing `date`
 */
export function weekWorkload(config) {
    return async function weekWorkloadFn(date) {
        // The API takes a Sunday to mean the following week, so send the Monday.
        const result = await enveloped(config, '/athletesvcs/athlete/schedule/weekworkload', {
            athleteId: config.athleteId,
            weekStartDate: toUsDate(startOfWeek(date)),
        });
        return responseOf(result)?.weeks?.[0] ?? null;
    };
}

/**
 * Build a `createSession(session)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(session: Session) => Promise<CreatedSession>} creates a session on the athlete's calendar
 */
export function createSession(config) {
    return async function createSessionFn(session) {
        if (!session || !session.name || !session.date || !session.time) {
            throw new Error('createSession requires `{ name, date, time }`.');
        }
        if (!session.phaseId) {
            throw new Error('createSession requires a `phaseId`.');
        }

        const payload = buildSessionPayload({
            athleteId: config.athleteId,
            phaseId: session.phaseId,
            name: session.name,
            date: session.date,
            time: session.time,
            durationSeconds: session.durationSeconds,
            sessionType: session.sessionType,
            sessionZoneLabel: session.sessionZoneLabel,
            location: session.location,
            image: session.image,
            sessionDetail: session.sessionDetail,
            overrides: session.overrides,
        });

        const result = await enveloped(config, '/athletesvcs/athlete/schedule/add', payload);

        const response = result?.body?.response;
        if (response?.newlyGeneratedId == null) {
            throw new Error('Tridot did not return an id for the new session.');
        }
        return { ...response, sessionId: String(response.newlyGeneratedId) };
    };
}

/**
 * Build an `updateSessionTime(sessionId, time)` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {(sessionId: string|number, time: string) => Promise<void>} updates the start time of a session
 */
export function updateSessionTime(config) {
    return async function updateSessionTimeFn(sessionId, time) {
        if (!sessionId || !time) {
            throw new Error('updateSessionTime requires (sessionId, time).');
        }
        await request('/athletesvcs/athlete/schedule/update-location-and-time', {
            method: 'PATCH',
            token: config.token,
            baseUrl: config.baseUrl,
            fetchImpl: config.fetchImpl,
            body: {
                memberId: config.athleteId,
                sessionId: String(sessionId),
                sessionTime: toApiTime(time),
            },
        });
    };
}
