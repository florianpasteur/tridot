import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createClient, login } from '../src/index.js';
import { failure, fakeFetch, ok } from './fake-fetch.js';

const created = ok({
    confirmationMessage: 'Successfully Updated session',
    newlyGeneratedId: 1001,
    requestType: 'update',
});

function setup(...replies) {
    const { fetchImpl, calls } = fakeFetch(...replies);
    const client = createClient({ token: 'test-token', athleteId: 42, fetchImpl });
    return { client, calls };
}

// The session shown in the README.
const readmeSession = {
    name: 'Push day',
    date: '2026-04-28',
    time: '6:00 AM',
    phaseId: 1234567,
    durationSeconds: 3600,
    sessionType: 'strength',
    location: 'Home',
    sessionDetail: { warmUp: '10 min easy bike', mainSet: '5x5 squats @ 80%', coolDown: 'Stretching' },
};

describe('login', () => {
    it('returns the response, with the athlete id under athleteProfile', async () => {
        const { fetchImpl } = fakeFetch(ok({ authToken: 'test-token', athleteProfile: { athleteId: 42 } }));

        const profile = await login('me@example.com', 'pw', { fetchImpl });

        assert.equal(profile.athleteProfile.athleteId, 42);
    });
});

describe('dayDetails', () => {
    it('queries with an ISO date whichever shape is passed', async () => {
        const { client, calls } = setup(ok({}), ok({}));

        await client.dayDetails('2026-07-30');
        await client.dayDetails('07/30/2026');

        for (const call of calls) assert.match(call.url, /\?date=2026-07-30&/);
    });
});

describe('createSession', () => {
    it('wraps the session and converts date and time', async () => {
        const { client, calls } = setup(created);

        await client.createSession(readmeSession);

        const [call] = calls;
        assert.equal(call.method, 'POST');
        assert.equal(call.url, 'https://api.tridot.com/athletesvcs/athlete/schedule/add');
        assert.deepEqual(call.json.header, { accessToken: 'test-token' });
        assert.equal(call.json.body.date, '04/28/2026');
        assert.equal(call.json.body.sessionTime, '6:00AM');
        assert.equal(call.json.body.athleteId, 42);
        assert.equal(call.json.body.phaseId, 1234567);
        assert.equal(call.json.body.sessionName, 'Push day');
        assert.deepEqual(call.json.body.sessionDetail, readmeSession.sessionDetail);
    });

    it('lets overrides win', async () => {
        const { client, calls } = setup(created);

        await client.createSession({ ...readmeSession, overrides: { sessionTime: '9:00PM' } });

        assert.equal(calls[0].json.body.sessionTime, '9:00PM');
    });

    it('returns the new id as sessionId, alongside the raw response', async () => {
        const { client } = setup(created);

        const result = await client.createSession(readmeSession);

        assert.equal(result.sessionId, '1001');
        assert.equal(result.newlyGeneratedId, 1001);
        assert.equal(result.requestType, 'update');
    });

    it('throws when no id comes back', async () => {
        const { client } = setup(ok({}));

        await assert.rejects(client.createSession(readmeSession), /did not return an id/);
    });

    it('rejects a bad date or time without calling the API', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.createSession({ ...readmeSession, date: '28/04/2026' }), /Invalid date/);
        await assert.rejects(client.createSession({ ...readmeSession, time: '18:00' }), /Invalid time/);
        assert.equal(calls.length, 0);
    });

    it('passes the server reason through on failure', async () => {
        const { client } = setup(failure('400', 'This change could not be read.'));

        await assert.rejects(client.createSession(readmeSession), /code 400: This change could not be read\./);
    });
});

describe('updateSessionTime', () => {
    it('sends the time without a space, not wrapped', async () => {
        const { client, calls } = setup();

        await client.updateSessionTime(1001, '7:00 AM');

        assert.equal(calls[0].method, 'PATCH');
        assert.deepEqual(calls[0].json, { memberId: 42, sessionId: '1001', sessionTime: '7:00AM' });
    });

    it('rejects a bad time without calling the API', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.updateSessionTime(1001, '07:00'), /Invalid time/);
        assert.equal(calls.length, 0);
    });
});

describe('exportWorkout', () => {
    // Distinct values, so a swapped mapping cannot pass. Checked against the
    // live API: prepend lands before the warm-up, WUMSInsert between warm-up
    // and main set, AppendMS after the main set.
    it('puts each extra time in the field for its position', async () => {
        const { client, calls } = setup();

        await client.exportWorkout(1001, {
            extraTimeBeforeWarmUp: 1,
            extraTimeBeforeMainSet: 2,
            extraTimeAfterMainSet: 3,
        });

        assert.equal(calls[0].json.defaultPrependWUTime, 1);
        assert.equal(calls[0].json.defaultWUMSInsertTime, 2);
        assert.equal(calls[0].json.defaultAppendMSTime, 3);
    });

    it('adds no extra time by default', async () => {
        const { client, calls } = setup();

        await client.exportWorkout(1001);

        assert.deepEqual(calls[0].json, {
            prefExportFileType: 'FIT',
            defaultPrependWUTime: 0,
            defaultWUMSInsertTime: 0,
            defaultAppendMSTime: 0,
            exportHrForLowIntensity: true,
            prefIntensityMetric: 'PACE',
        });
    });

    it('rejects values that look like seconds, or are not whole minutes', async () => {
        const { client, calls } = setup();

        for (const value of [600, 91, -1, 1.5, '5']) {
            await assert.rejects(
                client.exportWorkout(1001, { extraTimeBeforeMainSet: value }),
                /`extraTimeBeforeMainSet` is in minutes/
            );
        }
        assert.equal(calls.length, 0);
    });

    it('allows the 90 minute maximum', async () => {
        const { client, calls } = setup();

        await client.exportWorkout(1001, { extraTimeAfterMainSet: 90 });

        assert.equal(calls[0].json.defaultAppendMSTime, 90);
    });
});

describe('enveloped writes', () => {
    it('use the client base URL', async () => {
        const { fetchImpl, calls } = fakeFetch(created);
        const client = createClient({ token: 't', athleteId: 1, baseUrl: 'https://api.example', fetchImpl });

        await client.createSession(readmeSession);

        assert.equal(calls[0].url, 'https://api.example/athletesvcs/athlete/schedule/add');
        assert.equal(calls[0].headers.Authorization, 'Bearer t');
    });
});
