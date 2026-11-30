/**
 * A `fetchImpl` that records every call and answers from a queue. Fixtures are
 * hand-written with made-up ids and tokens: never paste real responses here.
 */
export function fakeFetch(...replies) {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({
            url,
            ...init,
            json: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        const reply = replies.shift() ?? {};
        const body = reply.raw ?? (reply.body === undefined ? '' : JSON.stringify(reply.body));
        return new Response(body, {
            status: reply.status ?? 200,
            statusText: reply.statusText ?? 'OK',
            headers: reply.headers,
        });
    };
    return { fetchImpl, calls };
}

export const ok = (response) => ({ body: { header: { status: 'success' }, body: { response } } });

export const failure = (code, msg, status = 500) => ({
    status,
    statusText: 'Internal Server Error',
    body: { header: { status: 'error' }, body: { response: { code, msg, errorType: 'system' } } },
});
