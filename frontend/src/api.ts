let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;

export function setToken(token: string | null) {
    csrfToken = token;
}

export class ApiError extends Error {
    constructor(public status: number, message: string) {
        super(message);
        this.name = 'ApiError';
    }
}

async function getCsrfToken(): Promise<string> {
    if (csrfToken) return csrfToken;
    if (!csrfRequest) {
        csrfRequest = api<{ token: string }>('/csrf')
            .then(data => {
                if (!data.token) throw new ApiError(500, 'Server did not return a session token.');
                csrfToken = data.token;
                return data.token;
            })
            .finally(() => { csrfRequest = null; });
    }
    return csrfRequest;
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const write = method !== 'GET';
    for (let attempt = 0; attempt < 2; attempt++) {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (write) headers['X-CSRF-TOKEN'] = await getCsrfToken();
        const form = body instanceof FormData;
        if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
        let response: Response;
        try {
            response = await fetch(`/api${path}`, {
                method,
                credentials: 'same-origin',
                cache: 'no-store',
                headers,
                body: body === undefined ? undefined : form ? body : JSON.stringify(body),
            });
        } catch {
            throw new ApiError(0, 'Cannot reach PG Manager. Check your connection and that the application server is running.');
        }
        if (response.status === 204) return undefined as T;
        if (response.status === 419 && write && attempt === 0) {
            csrfToken = null;
            continue;
        }
        const json = await response.json().catch(() => ({ message: `Backend returned a non-JSON response (${response.status}). Check the Laravel terminal and log.` }));
        if (!response.ok) {
            const errors = Object.values(json.errors ?? {}).flat().join(' ');
            throw new ApiError(response.status, errors || json.message || `Request failed (${response.status}).`);
        }
        if (typeof json.token === 'string') csrfToken = json.token;
        return json as T;
    }
    throw new ApiError(419, 'Session expired. Reload and sign in again.');
}
