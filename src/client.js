import { listDevices } from './devices.js';
import { assessmentHistory, intensities } from './performance.js';
import { getProfile } from './profile.js';
import { createSession, dayDetails, scheduleRange, updateSessionTime, weekWorkload } from './schedule.js';
import { seasonPhases } from './season.js';
import {
    experiencePoints,
    exportPreferences,
    exportWorkout,
    pushWorkout,
    workoutAvailability,
    workoutProfile,
} from './sessions.js';

/**
 * Shared configuration passed to every endpoint helper.
 *
 * @typedef {object} ClientConfig
 * @property {string} token - bearer token returned by `login()`
 * @property {number|string} athleteId - athlete (member) id
 * @property {string} [baseUrl] - override the API base URL (default `https://api.tridot.com`)
 * @property {typeof fetch} [fetchImpl] - custom fetch implementation (e.g. for tests)
 */

/**
 * Options accepted by {@link createClient}.
 *
 * @typedef {object} CreateClientOptions
 * @property {string} token - bearer token returned by `login()`
 * @property {number|string} athleteId - athlete (member) id
 * @property {string} [baseUrl] - override the API base URL (useful for tests)
 * @property {typeof fetch} [fetchImpl] - custom fetch implementation
 */

/**
 * Athlete-bound Tridot client returned by {@link createClient}.
 *
 * @typedef {object} TridotClient
 * @property {ClientConfig} config - the resolved config used by every method
 * @property {(date: string) => Promise<any>} dayDetails - fetch the schedule for a single day (`YYYY-MM-DD` or `MM/DD/YYYY`)
 * @property {(session: import('./schedule.js').Session) => Promise<import('./schedule.js').CreatedSession>} createSession - create a session on the calendar
 * @property {(sessionId: string|number, time: string) => Promise<void>} updateSessionTime - update the start time of a session
 * @property {(sessionId: string|number, vendorName: string, location: import('./sessions.js').Location) => Promise<void>} pushWorkout - push a session to a connected vendor
 * @property {(sessionId: string|number, options?: import('./sessions.js').WorkoutExportOptions) => Promise<import('./sessions.js').BinaryResponse>} exportWorkout - download an exported workout file (e.g. FIT)
 * @property {{ get: ReturnType<typeof getProfile> }} profile - the athlete's account
 * @property {{ range: ReturnType<typeof scheduleRange>, weekWorkload: ReturnType<typeof weekWorkload> }} schedule - the calendar, by week
 * @property {{ phases: ReturnType<typeof seasonPhases> }} season - training phases
 * @property {{ intensities: ReturnType<typeof intensities>, history: ReturnType<typeof assessmentHistory> }} performance - zones and past assessments
 * @property {{
 *   exportPreferences: ReturnType<typeof exportPreferences>,
 *   availability: ReturnType<typeof workoutAvailability>,
 *   profile: ReturnType<typeof workoutProfile>,
 *   xp: ReturnType<typeof experiencePoints>,
 * }} sessions - details of planned workouts
 * @property {{ list: ReturnType<typeof listDevices> }} devices - connected devices
 */

/**
 * Create a Tridot API client bound to a specific athlete + auth token.
 *
 * @param {CreateClientOptions} options
 * @returns {TridotClient}
 */
export function createClient({
    token,
    athleteId,
    baseUrl,
    fetchImpl,
} = {}) {
    if (!token) throw new Error('createClient requires a `token`.');
    if (!athleteId) throw new Error('createClient requires an `athleteId`.');

    /** @type {ClientConfig} */
    const config = { token, athleteId, baseUrl, fetchImpl };

    return {
        config,
        dayDetails: dayDetails(config),
        createSession: createSession(config),
        updateSessionTime: updateSessionTime(config),
        pushWorkout: pushWorkout(config),
        exportWorkout: exportWorkout(config),
        profile: {
            get: getProfile(config),
        },
        schedule: {
            range: scheduleRange(config),
            weekWorkload: weekWorkload(config),
        },
        season: {
            phases: seasonPhases(config),
        },
        performance: {
            intensities: intensities(config),
            history: assessmentHistory(config),
        },
        sessions: {
            exportPreferences: exportPreferences(config),
            availability: workoutAvailability(config),
            profile: workoutProfile(config),
            xp: experiencePoints(config),
        },
        devices: {
            list: listDevices(config),
        },
    };
}
