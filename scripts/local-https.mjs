// Private LAN development only. Run Laravel on 127.0.0.1:8000 first.
// No third-party dependencies, no public tunnel, no certificate verification bypass.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';

const [ip, certPath, keyPath] = process.argv.slice(2);
const port = 8443;
const addresses = Object.values(networkInterfaces()).flat();
const privateAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/;
if (!ip || !isIPv4(ip) || !privateAddress.test(ip)
    || !addresses.some(address => address?.address === ip) || !certPath || !keyPath) {
    console.error('Usage: node scripts/local-https.mjs <your-private-LAN-IP> <certificate.pem> <key.pem>');
    process.exit(1);
}

const origin = `https://${ip}:${port}`;
const expectedHost = `${ip}:${port}`;
const hopByHop = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

function forwardHeaders(headers) {
    const nominated = String(headers.connection ?? '').toLowerCase().split(',').map(value => value.trim());
    return Object.fromEntries(Object.entries(headers).filter(([name]) =>
        !hopByHop.has(name) && !nominated.includes(name)
        && name !== 'forwarded' && !name.startsWith('x-forwarded-')));
}

const server = createServer({
    cert: readFileSync(certPath),
    key: readFileSync(keyPath),
    minVersion: 'TLSv1.2',
}, (incoming, outgoing) => {
    if (incoming.headers.host !== expectedHost || !incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
        outgoing.writeHead(400).end('Use the configured local HTTPS address.');
        return;
    }

    const upstream = request({
        hostname: '127.0.0.1',
        port: 8000,
        path: incoming.url,
        method: incoming.method,
        headers: {
            ...forwardHeaders(incoming.headers),
            host: expectedHost,
            'x-forwarded-proto': 'https',
            'x-forwarded-host': expectedHost,
            'x-forwarded-port': String(port),
        },
        timeout: 120_000,
    }, response => {
        const headers = forwardHeaders(response.headers);
        // Only rewrite redirects issued to our own HTTP origin, never external links.
        for (const from of [`http://${expectedHost}`, 'http://127.0.0.1:8000']) {
            if (typeof headers.location === 'string'
                && (headers.location === from || headers.location.startsWith(`${from}/`))) {
                headers.location = origin + headers.location.slice(from.length);
            }
        }
        outgoing.writeHead(response.statusCode ?? 502, headers);
        response.pipe(outgoing);
        response.on('error', () => outgoing.destroy());
    });

    upstream.on('timeout', () => upstream.destroy(new Error('Laravel timed out')));
    upstream.on('error', error => {
        console.error('Laravel connection:', error.message);
        if (outgoing.headersSent) outgoing.destroy();
        else outgoing.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
            .end('Laravel is not responding on 127.0.0.1:8000.');
    });
    incoming.on('aborted', () => upstream.destroy());
    outgoing.on('close', () => { if (!outgoing.writableEnded) upstream.destroy(); });
    incoming.pipe(upstream);
});

server.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
});
server.listen(port, ip, () => console.log(`Private development URL: ${origin}`));
