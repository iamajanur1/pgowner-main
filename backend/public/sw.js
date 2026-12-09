/* The only cached resource is a public, generic offline screen. */
const CACHE = 'pg-manager-offline-v2';
const OFFLINE = '/offline.html';

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        // Reject authentication redirects and accidental HTML fallbacks.
        const response = await fetch(OFFLINE, { cache: 'reload', redirect: 'error' });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
            throw new Error('Offline screen is unavailable.');
        }
        await cache.put(OFFLINE, response);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        const previous = keys.filter(key => key.startsWith('pg-manager-offline-') && key !== CACHE);
        await Promise.all(previous.map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (request.mode !== 'navigate') return;
    if (/^\/(api|branding|app|icons)(\/|$)/.test(url.pathname)) return;

    event.respondWith((async () => {
        try {
            return await fetch(request);
        } catch {
            const cache = await caches.open(CACHE);
            return (await cache.match(OFFLINE)) ?? new Response('Offline. Reconnect to continue.', {
                status: 503,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            });
        }
    })());
});
