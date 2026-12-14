export class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export async function request<T>(scope: 'public' | 'admin', path: string, method = 'GET', body?: unknown): Promise<T> {
    const base = `/api/central/${scope}`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (method !== 'GET') {
        const r = await fetch(`${base}/csrf`, { credentials: 'same-origin', cache: 'no-store', headers });
        if (!r.ok)
            throw new HttpError(r.status, 'Could not start a secure session. Refresh and retry.');
        const { token } = await r.json() as {
            token: string;
        };
        headers['X-CSRF-TOKEN'] = token;
        headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(base + path, { method, credentials: 'same-origin', cache: 'no-store', headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const errors = data?.errors as Record<string, string[]> | undefined;
        throw new HttpError(response.status, errors ? Object.values(errors).flat().join(' ') : response.status >= 500 ? 'Server unavailable. Please try again.' : data?.message || 'Request failed.');
    }
    if (data === null)
        throw new HttpError(502, 'Unexpected server response.');
    return data as T;
}
export const admin = <T,>(path: string, method = 'GET', body?: unknown) => request<T>('admin', path, method, body);
export const pub = <T,>(path: string, method = 'GET', body?: unknown) => request<T>('public', path, method, body);
export const money = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);
export const localDate = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
export const message = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong.';
