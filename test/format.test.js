import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfWeek, toApiTime, toIsoDate, toIsoRange, toUsDate } from '../src/format.js';

describe('dates', () => {
    it('accepts both shapes and converts between them', () => {
        for (const input of ['2026-04-08', '04/08/2026', '4/8/2026', ' 2026-04-08 ']) {
            assert.equal(toIsoDate(input), '2026-04-08');
            assert.equal(toUsDate(input), '04/08/2026');
        }
    });

    it('accepts a leap day', () => {
        assert.equal(toUsDate('2028-02-29'), '02/29/2028');
    });

    it('rejects impossible or unrecognised dates', () => {
        for (const input of ['2026-02-29', '2026-13-01', '13/01/2026', '28/11/2026', '2026-4-8', '', undefined]) {
            assert.throws(() => toIsoDate(input), /Invalid date/, `${input}`);
        }
    });
});

describe('weeks and ranges', () => {
    it('adds days across month and year ends', () => {
        assert.equal(addDays('2026-12-31', 1), '2027-01-01');
        assert.equal(addDays('03/01/2028', -1), '2028-02-29');
    });

    it('finds the Monday of the week, counting Sunday as the last day', () => {
        // 2026-11-30 is a Monday.
        for (const day of ['2026-11-30', '2026-12-02', '2026-12-06']) {
            assert.equal(startOfWeek(day), '2026-11-30', day);
        }
        assert.equal(startOfWeek('2026-12-07'), '2026-12-07');
    });

    it('rejects a range that runs backwards', () => {
        assert.deepEqual(toIsoRange('2026-11-30', '11/30/2026'), { from: '2026-11-30', to: '2026-11-30' });
        assert.throws(() => toIsoRange('2026-12-01', '2026-11-30'), /Invalid date range/);
    });
});

describe('times', () => {
    it('removes the space the API rejects, and any leading zero', () => {
        assert.equal(toApiTime('6:00 AM'), '6:00AM');
        assert.equal(toApiTime('06:00AM'), '6:00AM');
        assert.equal(toApiTime('12:45 pm'), '12:45PM');
        assert.equal(toApiTime(' 7:30AM '), '7:30AM');
    });

    it('rejects 24-hour and malformed times', () => {
        for (const input of ['18:00', '0:30 AM', '13:00 PM', '6:60 AM', '6 AM', '', undefined]) {
            assert.throws(() => toApiTime(input), /Invalid time/, `${input}`);
        }
    });
});
