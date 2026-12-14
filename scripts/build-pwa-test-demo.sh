#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$ROOT/releases/pwa-demo"
[[ ! -e "$TARGET" ]] || { echo 'pwa-demo already exists. Do not regenerate over it; use update-pwa-client.sh pwa-demo.' >&2; exit 1; }
bash "$ROOT/scripts/build-client-release.sh" pwa-demo
node - "$TARGET/.env.example" <<'JS'
const fs = require('fs'); const file = process.argv[2];
let text = fs.readFileSync(file,'utf8');
const env = {APP_NAME:'"PG Owner Test Demo"', APP_ENV:'local', APP_DEBUG:'false', APP_URL:'http://localhost:8001', APP_KEY:'', DB_CONNECTION:'mysql', DB_DATABASE:'pg_manager_pwa_demo', DB_USERNAME:'root', DB_PASSWORD:'', SESSION_COOKIE:'pg_pwa_demo_session', SESSION_SECURE_COOKIE:'false', PG_DEPLOYMENT_MODE:'demo', PG_PUBLIC_DEMO:'false', PG_DEMO_ENABLED:'false', PG_DEMO_DATABASE:'pg_manager_pwa_demo', PG_BACKUP_ENABLED:'false', PG_CLIENT_ID:'', PG_CENTRAL_API_URL:'', PG_INSTALLATION_TOKEN:''};
for (const [key,value] of Object.entries(env)) {
    text = text.replace(new RegExp(`^${key}=.*(?:\\r?\\n|$)`,'gm'),'');
    text += `\n${key}=${value}\n`;
}
fs.writeFileSync(file,text);
JS
printf 'Private credential-based PWA demo: %s\n' "$TARGET"
printf 'Create pg_manager_pwa_demo separately; never reuse a client DB. Follow docs/PG_OWNER_PWA_SETUP.md.\n'
