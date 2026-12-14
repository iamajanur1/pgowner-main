#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-public-demo}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central && "$NAME" != demo ]] || { echo 'Choose a simple demo release name (e.g. public-demo).' >&2; exit 1; }
[[ -f "$ROOT/backend/app/Http/Middleware/DemoBoundary.php" && -f "$ROOT/backend/app/Services/DemoAccess.php" ]] && grep -q 'DemoBoundary::class' "$ROOT/backend/routes/web.php" || { echo 'Merge and verify the Smart Demo patch first; demo activation remains deferred.' >&2; exit 1; }
node "$ROOT/scripts/install-stage2.mjs" --check
bash "$ROOT/scripts/build-client-release.sh" "$NAME"
TARGET="$ROOT/releases/$NAME"
node - "$TARGET/.env.example" <<'JS'
const fs=require('fs'); const file=process.argv[2];let s=fs.readFileSync(file,'utf8');
const vars={PG_DEPLOYMENT_MODE:'demo',PG_PUBLIC_DEMO:'true',PG_DEMO_ENABLED:'false',PG_DEMO_DATABASE:'pg_manager_demo',DB_DATABASE:'pg_manager_demo',APP_DEBUG:'false',APP_URL:'http://localhost:8001',SESSION_COOKIE:'pg_demo_session',PG_BACKUP_ENABLED:'false',PG_CLIENT_ID:'',PG_INSTALLATION_TOKEN:'',PG_CENTRAL_API_URL:''};
for (const [k,v] of Object.entries(vars)) {s=s.replace(new RegExp(`^${k}=.*(?:\r?\n|$)`,'gm'),'');s+=`\n${k}=${v}\n`;}
fs.writeFileSync(file,s);
JS
printf 'Demo release generated at %s. Use separate DB and key; enable PG_DEMO_ENABLED only during initial seed.\n' "$TARGET"
