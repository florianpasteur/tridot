import { enveloped, responseOf } from './envelope.js';

/** @typedef {import('./client.js').ClientConfig} ClientConfig */

/**
 * Build a `devices.list()` function bound to the given client config.
 *
 * @param {ClientConfig} config
 * @returns {() => Promise<Array<Record<string, any>>>} lists connected devices. The shape of an entry is not yet known
 */
export function listDevices(config) {
    return async function listDevicesFn() {
        const result = await enveloped(config, '/athletesvcs/athlete/device/devices', {
            athleteId: config.athleteId,
        });
        return responseOf(result) ?? [];
    };
}
