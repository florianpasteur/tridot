import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { request, requestBinary, TridotHttpError } from '../src/http.js';
import { failure, fakeFetch } from './fake-fetch.js';

describe('request', () => {
    it('sends FormData untouched and leaves Content-Type to fetch', async () => {
        const { fetchImpl, calls } = fakeFetch();
        const form = new FormData();
        form.append('uploadMetaData', '{}');

        await request('/upload', { method: 'POST', body: form, fetchImpl });

        assert.equal(calls[0].body, form);
        assert.equal('Content-Type' in calls[0].headers, false);
    });

    it('sends a JSON body on DELETE', async () => {
        const { fetchImpl, calls } = fakeFetch();

        await request('/thing', { method: 'DELETE', body: { id: 1 }, fetchImpl });

        assert.equal(calls[0].method, 'DELETE');
        assert.deepEqual(calls[0].json, { id: 1 });
        assert.equal(calls[0].headers['Content-Type'], 'application/json');
    });

    it('can target another host', async () => {
        const { fetchImpl, calls } = fakeFetch();

        await request('/racex/race-distances', { baseUrl: 'https://racex.example', fetchImpl });

        assert.equal(calls[0].url, 'https://racex.example/racex/race-distances');
    });

    it('returns null for an empty body', async () => {
        const { fetchImpl } = fakeFetch();

        assert.equal(await request('/empty', { fetchImpl }), null);
    });
});

describe('TridotHttpError', () => {
    for (const [name, send] of [['request', request], ['requestBinary', requestBinary]]) {
        it(`reports Tridot's code and reason from ${name}`, async () => {
            const { fetchImpl } = fakeFetch(failure('22102', 'Valid format for time is 10:00AM'));

            await assert.rejects(send('/x', { fetchImpl }), (error) => {
                assert.ok(error instanceof TridotHttpError);
                assert.equal(error.status, 500);
                assert.equal(error.code, '22102');
                assert.equal(error.serverMessage, 'Valid format for time is 10:00AM');
                assert.equal(
                    error.message,
                    'Tridot request failed: 500 Internal Server Error (code 22102: Valid format for time is 10:00AM)'
                );
                return true;
            });
        });
    }

    it('shows the code alone when there is no message', async () => {
        const { fetchImpl } = fakeFetch(failure('100', null));

        await assert.rejects(request('/x', { fetchImpl }), /Internal Server Error \(code 100\)$/);
    });

    it('leaves no gap when there is no status text', async () => {
        const { fetchImpl } = fakeFetch({ ...failure('100', 'Session not found'), statusText: '' });

        await assert.rejects(request('/x', { fetchImpl }), {
            message: 'Tridot request failed: 500 (code 100: Session not found)',
        });
    });

    it('reads the framework error shape', async () => {
        const { fetchImpl } = fakeFetch({ status: 404, statusText: 'Not Found', body: { message: 'No handler' } });

        await assert.rejects(request('/x', { fetchImpl }), /404 Not Found \(No handler\)$/);
    });

    it('copes with a body that is not JSON', async () => {
        const { fetchImpl } = fakeFetch({ status: 502, statusText: 'Bad Gateway', raw: '<html>' });

        await assert.rejects(request('/x', { fetchImpl }), (error) => {
            assert.equal(error.message, 'Tridot request failed: 502 Bad Gateway');
            assert.equal(error.body, '<html>');
            assert.equal(error.code, undefined);
            return true;
        });
    });
});
