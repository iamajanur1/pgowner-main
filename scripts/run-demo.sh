#!/usr/bin/env bash
# Local PG Owner demo: build the current master frontend and serve it over LAN HTTPS.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DEMO="$ROOT/releases/pwa-demo"
CA="$HOME/.pg-manager-dev-ca"
MODE="${1:-}"
case "$MODE" in ''|--no-build|--sync-step-one) ;; *) echo 'Usage: bash scripts/run-demo.sh [--no-build|--sync-step-one]' >&2; exit 1;; esac
[[ $# -le 1 ]] || { echo 'Supply at most one option.' >&2; exit 1; }
[[ -d "$DEMO" && ! -L "$DEMO" && -f "$DEMO/.env" && -f "$DEMO/artisan" && -f "$DEMO/vendor/autoload.php" && ! -f "$DEMO/.pg-central-release" ]] || { echo 'Initialize releases/pwa-demo first.' >&2; exit 1; }
for cmd in php node ipconfig openssl lsof curl rsync; do command -v "$cmd" >/dev/null || { echo "Missing command: $cmd" >&2; exit 1; }; done
for port in 8001 8444; do
    if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
        echo "Port $port is already in use. Stop your previous demo server first (Ctrl+C)." >&2
        exit 1
    fi
done
IP="$(ipconfig getifaddr en0 || true)"
[[ -n "$IP" ]] || { echo 'Connect your Mac to Wi-Fi/hotspot first.' >&2; exit 1; }
node -e 'const ip=process.argv[1]; if(!/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip)) {console.error("A private LAN IP is required.");process.exit(1)}' "$IP"
[[ -f "$CA/rootCA.pem" && -f "$CA/rootCA-key.pem" ]] || { echo 'Existing dedicated CA is missing. Restore it before running the demo.' >&2; exit 1; }
if ! (openssl verify -CAfile "$CA/rootCA.pem" "$CA/lan.pem" >/dev/null 2>&1 && node - "$CA/lan.pem" "$CA/lan-key.pem" "$IP" <<'JS'
const fs = require('node:fs');
const {X509Certificate,createPrivateKey}=require('node:crypto');
try {
  const cert = new X509Certificate(fs.readFileSync(process.argv[2]));
  const key = createPrivateKey(fs.readFileSync(process.argv[3]));
  if (!cert.checkIP(process.argv[4]) || !cert.checkPrivateKey(key) || Date.now() < Date.parse(cert.validFrom) || Date.now() >= Date.parse(cert.validTo)) process.exit(1);
} catch (_) { process.exit(1); }
JS
); then
    echo 'Refreshing HTTPS certificate with the existing CA…'
    bash scripts/prepare-local-https.sh
fi
if [[ "$MODE" != --no-build ]] && grep -Eq '^PG_UPDATES_PILOT=true$' "$DEMO/.env"; then
    echo 'Paired update pilot: use --no-build to avoid overwriting the installed version.' >&2
    exit 1
fi
if [[ "$MODE" != --no-build ]]; then
    bash scripts/build.sh
    if [[ "$MODE" == --sync-step-one ]]; then
        bash scripts/update-step-one-client.sh pwa-demo
        echo 'Backend sync completed. Apply any pending migrations separately.'
    else
        [[ -f "$ROOT/backend/public/app/index.html" ]] || { echo 'Frontend build missing.' >&2; exit 1; }
        [[ ! -L "$DEMO/public" && ! -L "$DEMO/public/app" ]] || { echo 'Unexpected symlink in demo public directory.' >&2; exit 1; }
        mkdir -p "$DEMO/public/app"
        rsync -a --delete "$ROOT/backend/public/app/" "$DEMO/public/app/"
        echo 'Demo frontend updated. Database, .env and backend untouched.'
    fi
fi
[[ -f "$DEMO/public/app/index.html" ]] || { echo 'Demo frontend missing. Run without --no-build.' >&2; exit 1; }
ORIGIN="https://$IP:8444"
# Clear configuration only; no migrations, seeding, or database resets.
(cd "$DEMO" && php artisan config:clear)
laravel_pid=''
https_pid=''
cleanup() {
    [[ -z "$https_pid" ]] || kill "$https_pid" 2>/dev/null || true
    [[ -z "$laravel_pid" ]] || kill "$laravel_pid" 2>/dev/null || true
    [[ -z "$https_pid" ]] || wait "$https_pid" 2>/dev/null || true
    [[ -z "$laravel_pid" ]] || wait "$laravel_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
(cd "$DEMO" && APP_URL="$ORIGIN" exec php artisan serve --host=127.0.0.1 --port=8001 --tries=1) &
laravel_pid=$!
ready=0
for ((i=0;i<30;i++)); do
    kill -0 "$laravel_pid" 2>/dev/null || { echo 'Laravel stopped during startup.' >&2; exit 1; }
    if curl -s --max-time 1 -o /dev/null http://127.0.0.1:8001/; then ready=1; break; fi
    sleep 1
done
[[ "$ready" == 1 ]] || { echo 'Laravel did not respond. Check MySQL and the server logs.' >&2; exit 1; }
node scripts/local-https.mjs "$IP" "$CA/lan.pem" "$CA/lan-key.pem" 8001 8444 &
https_pid=$!
echo "Open on laptop and mobile: $ORIGIN"
echo 'Press Ctrl+C to stop both services.'
wait "$https_pid"
