import { get, responseOf } from './envelope.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

/**
 * The signed-in athlete's account.
 *
 * @typedef {object} Profile
 * @property {Record<string, any>} athleteProfile - name, thresholds, measurement system, subscription and more
 * @property {string} authToken - a token issued with this response
 * @property {any} coachProfile
 * @property {string} userType
 */

/**
 * Build a `profile.get()` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {() => Promise<Profile|null>} fetches the profile of the token's owner
 */
export function getProfile(config) {
    return async function getProfileFn() {
        return responseOf(await get(config, '/athletesvcs/athlete/user/profile'));
    };
}
