import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toApiTime, toIsoDate, toUsDate } from '../src/format.js';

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
