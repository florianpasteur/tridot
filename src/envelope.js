import { request } from './http.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

/**
 * Send a request in the `{ header: { accessToken }, body }` envelope that many
 * Tridot endpoints require.
 *
 * @param {ClientConfig} config
 * @param {string} path - path relative to the base URL
 * @param {unknown} body - the payload to wrap
 * @param {{ method?: string }} [options] - default method is `"POST"`
 * @returns {Promise<any>} parsed response body
 */
export function enveloped(config, path, body, { method = 'POST' } = {}) {
    return request(path, {
        method,
        token: config.token,
        baseUrl: config.baseUrl,
        fetchImpl: config.fetchImpl,
        body: { header: { accessToken: config.token }, body },
    });
}

/**
 * Send an authenticated `GET` request.
 *
 * @param {ClientConfig} config
 * @param {string} path - path relative to the base URL, query string included
 * @returns {Promise<any>} parsed response body
 */
export function get(config, path) {
    return request(path, {
        token: config.token,
        baseUrl: config.baseUrl,
        fetchImpl: config.fetchImpl,
    });
}

/**
 * The payload of a `{ header, body: { response } }` answer.
 *
 * @param {any} result - parsed response body
 * @returns {any} `body.response`, or `null` when there is none
 */
export function responseOf(result) {
    return result?.body?.response ?? null;
}
