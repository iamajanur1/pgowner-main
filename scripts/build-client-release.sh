#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-client}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central && "$NAME" != demo ]] || { echo 'Use a simple release name other than central or demo.' >&2; exit 1; }
TARGET="$ROOT/releases/$NAME"
[[ ! -e "$TARGET" ]] || { echo 'Release already exists; choose a new name.' >&2; exit 1; }
node "$ROOT/scripts/install-stage2.mjs" --check
# Client artifact: use the unchanged client build, do not include the source frontend.
bash "$ROOT/scripts/build.sh"
mkdir -p "$ROOT/releases"
STAGING="$(mktemp -d "$ROOT/releases/.client.XXXXXX")"
trap 'rm -rf "$STAGING"' EXIT
mkdir -p "$STAGING"/{public,bootstrap/cache,storage/app/private,storage/framework/{cache/data,sessions,views},storage/logs}
for folder in app config database routes; do
  rsync -a --exclude='*.sqlite*' --exclude='*.sql*' --exclude='*.bak' --exclude='*.pem' --exclude='*.key' --exclude='.env*' "$ROOT/backend/$folder/" "$STAGING/$folder/"
done
cp "$ROOT/backend/artisan" "$ROOT/backend/composer.json" "$ROOT/backend/.env.example" "$STAGING/"
if [[ -f "$ROOT/backend/composer.lock" ]]; then cp "$ROOT/backend/composer.lock" "$STAGING/"; fi
cp "$ROOT/backend/bootstrap/app.php" "$ROOT/backend/bootstrap/providers.php" "$STAGING/bootstrap/"
for file in index.php .htaccess sw.js offline.html; do if [[ -f "$ROOT/backend/public/$file" ]]; then cp "$ROOT/backend/public/$file" "$STAGING/public/"; fi; done
for folder in app icons; do if [[ -d "$ROOT/backend/public/$folder" ]]; then cp -R "$ROOT/backend/public/$folder" "$STAGING/public/"; fi; done
# Reject symlinks and accidental real environment files or central source directories.
if find "$STAGING" -type l -print -quit | grep -q .; then echo 'Unexpected symlink in release.' >&2; exit 1; fi
if find "$STAGING" \( -name '.env' -o -name central -o -name central-ui -o -name CentralAdmin.php \) -print -quit | grep -q .; then echo 'Unexpected central or private configuration in client release.' >&2; exit 1; fi
# Never ship a paired installation or enabled demo in a normal client environment template.
node - "$STAGING/.env.example" <<'JS'
const fs = require('fs'); const file = process.argv[2];
const values = { APP_KEY:'', DB_PASSWORD:'', PG_DEPLOYMENT_MODE:'client', PG_CLIENT_ID:'', PG_CENTRAL_API_URL:'', PG_INSTALLATION_TOKEN:'', PG_PUBLIC_DEMO:'false', PG_DEMO_ENABLED:'false', PG_DEMO_DATABASE:'', PG_DEMO_CONTACT_URL:'' };
let s = fs.readFileSync(file,'utf8');
for(const [k,v] of Object.entries(values)) { s = s.replace(new RegExp(`^${k}=.*(?:\\r?\\n|$)`,'gm'),''); s += `\n${k}=${v}\n`; }
fs.writeFileSync(file,s);
JS
mv "$STAGING" "$TARGET"
trap - EXIT
printf 'Client release generated: %s\n' "$TARGET"
