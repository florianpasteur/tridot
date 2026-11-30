export const DEFAULT_BASE_URL = 'https://api.tridot.com';
export const DEFAULT_REFERRER = 'https://app.tridot.com/';

/**
 * Build the standard set of Tridot request headers.
 *
 * @param {string|null|undefined} token - bearer token, sent as the `Authorization` header
 * @param {Record<string, string>} [extra] - additional headers, merged on top of the defaults
 * @returns {Record<string, string>}
 */
export function buildHeaders(token, extra = {}) {
    return {
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Content-Type': 'application/json',
        'X-Desired-Language': 'en',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-site',
        'Authorization': `Bearer ${token == null ? 'null' : token}`,
        ...extra,
    };
}

/**
 * Error thrown by {@link request} for any non-2xx response.
 */
export class TridotHttpError extends Error {
    /**
     * @param {Response} response - the failed `fetch` response
     * @param {unknown} body - parsed JSON body, or raw text if it wasn't JSON
     */
    constructor(response, body) {
        const { code, serverMessage } = readServerError(body);
        const reason = [code && `code ${code}`, serverMessage].filter(Boolean).join(': ');
        // `statusText` is empty over HTTP/2.
        const status = [response.status, response.statusText].filter(Boolean).join(' ');
        super(`Tridot request failed: ${status}` + (reason ? ` (${reason})` : ''));
        /** @type {string|undefined} Tridot's own error code, when the body has one */
        this.code = code;
        /** @type {string|undefined} Tridot's explanation, when the body has one */
        this.serverMessage = serverMessage;
        /** @type {'TridotHttpError'} */
        this.name = 'TridotHttpError';
        /** @type {number} */
        this.status = response.status;
        /** @type {string} */
        this.statusText = response.statusText;
        /** @type {string} */
        this.url = response.url;
        /** @type {unknown} */
        this.body = body;
    }
}

/**
 * Pull the error code and message out of a failed response body. Tridot
 * services answer with `{ body: { response: { code, msg } } }`; the
 * underlying framework answers with `{ message }`.
 *
 * @param {any} body
 * @returns {{ code?: string, serverMessage?: string }}
 */
function readServerError(body) {
    const detail = body?.body?.response;
    const code = detail?.code;
    const message = detail?.msg || body?.message;
    return {
        code: code == null || code === '' ? undefined : String(code),
        serverMessage: typeof message === 'string' && message ? message : undefined,
    };
}

/**
 * Options accepted by {@link request}.
 *
 * @typedef {object} RequestOptions
 * @property {string} [method] - HTTP method, default `"GET"`
 * @property {string} [token] - bearer token sent as the `Authorization` header
 * @property {unknown} [body] - request body, for any method. Objects are `JSON.stringify`-d; strings and `FormData` are sent as-is
 * @property {Record<string, string>} [headers] - additional headers merged on top of the defaults
 * @property {string} [baseUrl] - override the API base URL (default `https://api.tridot.com`)
 * @property {string} [referrer] - `Referer` header value (default `https://app.tridot.com/`)
 * @property {typeof fetch} [fetchImpl] - custom fetch implementation
 */

/**
 * Thin wrapper around `fetch` that handles the Tridot-specific headers,
 * base URL and JSON parsing. Throws {@link TridotHttpError} for non-2xx
 * responses.
 *
 * @param {string} path - path relative to `baseUrl`, including any query string
 * @param {RequestOptions} [options]
 * @returns {Promise<any>} parsed JSON body, raw text if the body wasn't JSON, or `null` for an empty body
 */
export async function request(path, options = {}) {
    const response = await send(path, options);
    const text = await response.text();
    const parsed = text ? safeJsonParse(text) : null;

    if (!response.ok) {
        throw new TridotHttpError(response, parsed ?? text);
    }

    return parsed;
}

/**
 * Same transport as {@link request}, but reads the response as binary data.
 * Use for endpoints that return files (e.g. FIT export).
 *
 * @param {string} path
 * @param {RequestOptions} [options]
 * @returns {Promise<{ arrayBuffer: ArrayBuffer, contentType: string, contentDisposition: string | null }>}
 */
export async function requestBinary(path, options = {}) {
    const response = await send(path, options);

    if (!response.ok) {
        const text = await response.text();
        const parsed = text ? safeJsonParse(text) : null;
        throw new TridotHttpError(response, parsed ?? text);
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
        arrayBuffer,
        contentType: response.headers.get('content-type') ?? '',
        contentDisposition: response.headers.get('content-disposition'),
    };
}

/**
 * Perform the `fetch` call shared by {@link request} and {@link requestBinary}.
 *
 * @param {string} path
 * @param {RequestOptions} options
 * @returns {Promise<Response>}
 */
async function send(path, {
    method = 'GET',
    token,
    body,
    headers,
    baseUrl = DEFAULT_BASE_URL,
    referrer = DEFAULT_REFERRER,
    fetchImpl,
}) {
    const fetchFn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) {
        throw new Error(
            'No fetch implementation available. Pass `fetchImpl` or run on a platform with global fetch (Node 18+).'
        );
    }

    const init = {
        method,
        credentials: 'include',
        mode: 'cors',
        referrer,
        headers: buildHeaders(token, headers),
    };

    if (body !== undefined && body !== null) {
        if (typeof FormData === 'function' && body instanceof FormData) {
            // `fetch` must set the multipart Content-Type itself, boundary included.
            delete init.headers['Content-Type'];
            init.body = body;
        } else {
            init.body = typeof body === 'string' ? body : JSON.stringify(body);
        }
    }

    return fetchFn(`${baseUrl}${path}`, init);
}

function safeJsonParse(text) {
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}
