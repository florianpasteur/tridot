import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createClient, TridotHttpError } from '../src/index.js';
import { failure, fakeFetch, ok } from './fake-fetch.js';

const API = 'https://api.tridot.com/athletesvcs';

function setup(...replies) {
    const { fetchImpl, calls } = fakeFetch(...replies);
    const client = createClient({ token: 'test-token', athleteId: 42, fetchImpl });
    return { client, calls };
}

/** Assert on the single call made, which must carry the token. */
function onlyCall(calls, method, path) {
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.method, method);
    assert.equal(call.url, `${API}${path}`);
    assert.equal(call.headers.Authorization, 'Bearer test-token');
    return call;
}

/** The payload of an enveloped call. */
function payload(call) {
    assert.deepEqual(call.json.header, { accessToken: 'test-token' });
    return call.json.body;
}

describe('profile.get', () => {
    it('returns the profile', async () => {
        const profile = { authToken: 'next-token', athleteProfile: { athleteId: 42 }, coachProfile: null };
        const { client, calls } = setup(ok(profile));

        assert.deepEqual(await client.profile.get(), profile);
        onlyCall(calls, 'GET', '/athlete/user/profile');
    });
});

describe('schedule.range', () => {
    const week = { weekStart: '11/30/2026', weekEnd: '12/06/2026', phaseId: 7, days: [] };

    it('asks for every week that overlaps the range', async () => {
        const { client, calls } = setup(ok({ weeks: [week] }));

        // Wednesday to the following Wednesday.
        const result = await client.schedule.range('2026-12-02', '2026-12-09');

        assert.deepEqual(result.weeks, [week]);
        const call = onlyCall(calls, 'POST', '/athlete/schedule/multiweek');
        assert.deepEqual(payload(call), { athleteId: 42, fromDate: '11/30/2026', toDate: '12/10/2026' });
    });

    it('ends after the last day, so a single Monday still returns its week', async () => {
        const { client, calls } = setup(ok({ weeks: [week] }));

        await client.schedule.range('11/30/2026', '11/30/2026');

        assert.deepEqual(payload(calls[0]), { athleteId: 42, fromDate: '11/30/2026', toDate: '12/01/2026' });
    });

    it('rejects a backwards range without calling the API', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.schedule.range('2026-12-09', '2026-12-02'), /Invalid date range/);
        assert.equal(calls.length, 0);
    });
});

describe('schedule.weekWorkload', () => {
    it('sends the Monday of the week, also for a Sunday, and returns that week', async () => {
        const week = { weekStart: '2026-11-30 00:00:00.000', totalPlannedTime: '09:00' };
        const { client, calls } = setup(ok({ weeks: [week] }));

        assert.deepEqual(await client.schedule.weekWorkload('2026-12-06'), week);
        const call = onlyCall(calls, 'POST', '/athlete/schedule/weekworkload');
        assert.deepEqual(payload(call), { athleteId: 42, weekStartDate: '11/30/2026' });
    });

    it('returns null when no week comes back', async () => {
        const { client } = setup(ok({ weeks: [] }));

        assert.equal(await client.schedule.weekWorkload('2026-11-30'), null);
    });
});

describe('season.phases', () => {
    const phases = [
        { phaseId: null, raceStartDate: '2026-11-01 00:00:00.000', raceEndDate: '2026-11-08 00:00:00.000' },
        { phaseId: 7, raceStartDate: '2026-11-09 00:00:00.000', raceEndDate: '2027-02-21 00:00:00.000' },
    ];

    it('queries with ISO dates and returns the bare array', async () => {
        const { client, calls } = setup({ body: phases });

        assert.deepEqual(await client.season.phases('11/01/2026', '2026-12-05'), phases);
        onlyCall(
            calls,
            'GET',
            '/training-phase/phases-for-date-range?memberId=42&startDate=2026-11-01&endDate=2026-12-05'
        );
    });

    it('needs both dates, in order', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.season.phases('2026-11-01'), /Invalid date/);
        await assert.rejects(client.season.phases('2026-12-05', '2026-11-01'), /Invalid date range/);
        assert.equal(calls.length, 0);
    });
});

describe('performance.intensities', () => {
    const conditions = { swimUnits: 'meters', runUnits: 'kms', temperature: 16, humidity: 60, elevation: 0 };

    it('sends the conditions and returns the zones', async () => {
        const zones = { swim: [], bike: [{ zoneType: 'z1', power: '100' }], run: [] };
        const { client, calls } = setup(ok(zones));

        assert.deepEqual(await client.performance.intensities(conditions), zones);
        const call = onlyCall(calls, 'POST', '/athlete/ti/get');
        assert.deepEqual(payload(call), { athleteId: 42, ...conditions });
    });

    it('requires every condition, with known units', async () => {
        const { client, calls } = setup();

        for (const name of Object.keys(conditions)) {
            await assert.rejects(
                client.performance.intensities({ ...conditions, [name]: undefined }),
                new RegExp(`\`${name}\``)
            );
        }
        await assert.rejects(client.performance.intensities({ ...conditions, runUnits: 'km' }), /`runUnits`/);
        await assert.rejects(client.performance.intensities({ ...conditions, temperature: '16' }), /`temperature`/);
        await assert.rejects(client.performance.intensities(), /`swimUnits`/);
        assert.equal(calls.length, 0);
    });
});

describe('performance.history', () => {
    const history = [{ id: 5, assessmentDate: '2026-11-01 00:00:00.000' }];

    it('reads swim from its own endpoint', async () => {
        const { client, calls } = setup(ok(history));

        assert.deepEqual(await client.performance.history('swim'), history);
        onlyCall(calls, 'GET', '/member/42/threshold-history/swim');
    });

    for (const sport of ['bike', 'run']) {
        it(`reads ${sport} from past assessments`, async () => {
            const { client, calls } = setup(ok(history));

            assert.deepEqual(await client.performance.history(sport), history);
            const call = onlyCall(calls, 'POST', '/athlete/assess/past');
            assert.deepEqual(payload(call), { athleteId: 42, sessionType: sport });
        });
    }

    it('rejects other sports, which the API answers with nothing', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.performance.history('strength'), /`sport`/);
        assert.equal(calls.length, 0);
    });
});

describe('sessions.exportPreferences', () => {
    const saved = {
        prefExportFileType: 'ZWO',
        prefIntensityMetric: 'POWER',
        defaultPrependWUTime: 1,
        defaultWUMSInsertTime: 2,
        defaultAppendMSTime: 3,
        exportHrForLowIntensity: false,
        autoPushToGarmin: true,
        poolLength: null,
    };

    it('returns the saved values and the matching export options', async () => {
        const { client, calls } = setup(ok(saved));

        const result = await client.sessions.exportPreferences(1001);

        onlyCall(calls, 'GET', '/athlete/workout-preferences/42/session/1001');
        assert.equal(result.autoPushToGarmin, true);
        assert.deepEqual(result.exportOptions, {
            fileType: 'ZWO',
            metric: 'POWER',
            extraTimeBeforeWarmUp: 1,
            extraTimeBeforeMainSet: 2,
            extraTimeAfterMainSet: 3,
            exportHrForLowIntensity: false,
        });
    });

    it('gives options that exportWorkout sends back unchanged', async () => {
        const { client, calls } = setup(ok(saved));

        const { exportOptions } = await client.sessions.exportPreferences(1001);
        await client.exportWorkout(1001, exportOptions);

        for (const field of Object.keys(calls[1].json)) {
            assert.equal(calls[1].json[field], saved[field], field);
        }
    });

    it('leaves unset options out, so the export defaults apply', async () => {
        const { client } = setup(ok({ prefExportFileType: null, defaultAppendMSTime: null }));

        const result = await client.sessions.exportPreferences(1001);

        assert.deepEqual(result.exportOptions, {});
    });
});

describe('sessions.availability', () => {
    it('turns the string flags into booleans', async () => {
        const { client, calls } = setup({
            body: {
                isWorkoutDownloadAllowed: 'true',
                isWorkoutPushAllowed: 'false',
                pushDownloadErrorMessage: 'Not supported.',
            },
        });

        const result = await client.sessions.availability(1001);

        onlyCall(calls, 'GET', '/athlete/sessions/1001/workouts');
        assert.equal(result.isWorkoutDownloadAllowed, true);
        assert.equal(result.isWorkoutPushAllowed, false);
        assert.equal(result.pushDownloadErrorMessage, 'Not supported.');
    });

    it('throws for a session of someone else', async () => {
        const { client } = setup(failure('18007', 'Member is unauthorized to view the Session'));

        await assert.rejects(client.sessions.availability(1), TridotHttpError);
    });
});

describe('sessions.profile', () => {
    it('downloads the ZWO export and parses it', async () => {
        const { client, calls } = setup({
            raw: '<workout_file><sportType>run</sportType><workout>'
                + '<SteadyState Duration="600" Power="0.8"></SteadyState>'
                + '</workout></workout_file>',
        });

        const profile = await client.sessions.profile(1001);

        const call = onlyCall(calls, 'POST', '/athlete/sessions/1001/workout/export');
        assert.equal(call.json.prefExportFileType, 'ZWO');
        assert.equal(call.json.defaultPrependWUTime, 0);
        assert.equal(profile.sport, 'run');
        assert.equal(profile.segments[0].durationSeconds, 600);
    });
});

describe('sessions.xp', () => {
    it('queries a range', async () => {
        const { client, calls } = setup(ok({ week: [null] }));

        assert.deepEqual(await client.sessions.xp('11/30/2026', '2026-12-06'), { week: [null] });
        onlyCall(calls, 'GET', '/athlete/sessions/xp-score?startDate=2026-11-30&endDate=2026-12-06');
    });

    it('queries one day when there is no end date', async () => {
        const { client, calls } = setup(ok({ dayScore: {} }));

        await client.sessions.xp('2026-11-30');

        onlyCall(calls, 'GET', '/athlete/sessions/xp-score?startDate=2026-11-30');
    });

    it('rejects a backwards range', async () => {
        const { client, calls } = setup();

        await assert.rejects(client.sessions.xp('2026-12-06', '2026-11-30'), /Invalid date range/);
        assert.equal(calls.length, 0);
    });
});

describe('devices.list', () => {
    it('returns the devices', async () => {
        const { client, calls } = setup(ok([]));

        assert.deepEqual(await client.devices.list(), []);
        const call = onlyCall(calls, 'POST', '/athlete/device/devices');
        assert.deepEqual(payload(call), { athleteId: 42 });
    });
});
