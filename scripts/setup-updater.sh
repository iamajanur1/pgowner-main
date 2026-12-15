#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
[[ $# -eq 0 ]] || { echo 'Usage: bash scripts/setup-updater.sh' >&2; exit 1; }
for c in php node openssl rsync; do command -v "$c" >/dev/null || { echo "Missing $c" >&2; exit 1; }; done
for d in backend releases/pwa-demo releases/central; do
 [[ -f "$d/.env" && -f "$d/artisan" && -f "$d/vendor/autoload.php" && ! -L "$d" ]] || { echo "Initialize $d first." >&2; exit 1; }
done
if grep -Eq '^PG_UPDATES_PILOT=true$' releases/pwa-demo/.env; then echo 'Step 04 setup is for an unpaired baseline. Do not rebuild an active update pilot.' >&2; exit 1; fi
[[ -f releases/central/.pg-central-release ]] || { echo 'Central release marker missing.' >&2; exit 1; }
if command -v lsof >/dev/null; then for port in 8000 8001 8002 8443 8444; do if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then echo "Stop the server on port $port first." >&2; exit 1; fi; done; fi
# Explicitly refuse an ambiguous/same-name local database setup before migrations.
node --input-type=module - <<'JS'
import fs from 'node:fs';
const paths=['backend/.env','releases/pwa-demo/.env','releases/central/.env'];
const read=(p,k)=>{const lines=fs.readFileSync(p,'utf8').split(/\r?\n/).filter(l=>l.startsWith(k+'='));if(lines.length!==1)throw Error(`${p}: expected exactly one ${k}`);return lines[0].slice(k.length+1).trim().replace(/^['"]|['"]$/g,'');};
const values=paths.map((p,i)=>read(p,i===2?'CENTRAL_DB_DATABASE':'DB_DATABASE'));
if(values.some(v=>!v)||new Set(values).size!==3)throw Error('Separate main, demo and central databases required.');
if(read(paths[1],'PG_DEPLOYMENT_MODE')!=='demo'||read(paths[2],'PG_DEPLOYMENT_MODE')!=='central')throw Error('Demo or central deployment mode is incorrect.');
JS
php -r 'if(!class_exists("ZipArchive")||!function_exists("openssl_verify")){fwrite(STDERR,"Enable PHP zip and openssl before setup.\n");exit(1);}'
KEYDIR="${PG_UPDATE_KEY_DIR:-$HOME/.pgowner-signing}"
mkdir -p "$KEYDIR"; KEYDIR="$(cd "$KEYDIR" && pwd -P)"; case "$KEYDIR/" in "$ROOT/"*) echo 'Signing keys must stay outside the project.' >&2; exit 1;; esac; chmod 700 "$KEYDIR"
if [[ ! -f "$KEYDIR/release-private.pem" ]]; then
 [[ ! -e "$KEYDIR/release-public.pub" && ! -e backend/config/pg-update-public.pub && ! -e backend/central/config/pg-update-public.pub && ! -e releases/pwa-demo/config/pg-update-public.pub && ! -e releases/central/config/pg-update-public.pub ]] || { echo 'Existing public key found; restore the original private key instead of rotating.' >&2; exit 1; }
 (umask 077; openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$KEYDIR/release-private.pem")
fi
chmod 600 "$KEYDIR/release-private.pem"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
openssl pkey -in "$KEYDIR/release-private.pem" -pubout -out "$TMP"
for pub in "$KEYDIR/release-public.pub" backend/config/pg-update-public.pub backend/central/config/pg-update-public.pub releases/pwa-demo/config/pg-update-public.pub releases/central/config/pg-update-public.pub; do
 if [[ -e "$pub" ]] && ! cmp -s "$TMP" "$pub"; then echo "Signing key mismatch: $pub. Restore the original key." >&2; exit 1; fi
done
for pub in "$KEYDIR/release-public.pub" backend/config/pg-update-public.pub backend/central/config/pg-update-public.pub releases/pwa-demo/config/pg-update-public.pub releases/central/config/pg-update-public.pub; do cp "$TMP" "$pub"; chmod 644 "$pub"; done
node scripts/install-step-four.mjs source
# Copy only new Step 04 files, not unrelated source or locally edited files.
for f in app/Services/UpdatePackage.php app/Services/ClientUpdates.php app/Http/Controllers/ClientUpdateController.php config/pg_updates.php database/migrations/2026_12_16_000001_create_client_updates.php routes/updates.php routes/update-console.php tests/Feature/ClientUpdatesTest.php; do mkdir -p "releases/pwa-demo/$(dirname "$f")"; cp "backend/$f" "releases/pwa-demo/$f"; done
for f in app/Services/UpdatePackage.php app/Services/BusinessLifecycle.php app/Http/Controllers/UpdateRegistryController.php app/Console/Commands/ResumeBusinesses.php database/migrations/2026_12_16_000001_create_update_registry.php routes/updates.php tests/Feature/UpdateRegistryTest.php; do mkdir -p "releases/central/$(dirname "$f")"; cp "backend/central/$f" "releases/central/$f"; done
node scripts/install-step-four.mjs demo
node scripts/install-step-four.mjs central
# Compile both interfaces before changing the database schema.
bash scripts/build.sh
bash scripts/build-central.sh --frontend-only
for d in backend releases/pwa-demo releases/central; do (cd "$d" && php artisan config:clear && php artisan migrate --force && php artisan optimize:clear); done
rsync -a --delete backend/public/app/ releases/pwa-demo/public/app/
echo 'Step 04 setup complete. Do not reseed. Keep your private signing key outside the project.'
echo 'Start central: bash scripts/run-landing.sh --no-build'
echo 'Start demo: bash scripts/run-demo.sh --no-build'
