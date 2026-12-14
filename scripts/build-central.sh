#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-}"
TARGET="$ROOT/releases/central"
if [[ "$MODE" != "" && "$MODE" != "--frontend-only" && "$MODE" != "--update" ]]; then echo 'Usage: bash scripts/build-central.sh [--frontend-only|--update]' >&2; exit 1; fi
if [[ "$MODE" == "" && -e "$TARGET" ]]; then echo 'Central release already exists. Use --frontend-only for UI updates or --update for central source updates.' >&2; exit 1; fi
if [[ "$MODE" != "" && ! -f "$TARGET/.pg-central-release" ]]; then echo 'No verified central release found.' >&2; exit 1; fi
cd "$ROOT/frontend"
if [[ ! -x node_modules/.bin/vite ]]; then echo 'Run npm install in frontend first.' >&2; exit 1; fi
./node_modules/.bin/tsc --project central/tsconfig.json --noEmit
./node_modules/.bin/vite build --config central/vite.config.ts
if [[ "$MODE" == "--frontend-only" ]]; then
  mkdir -p "$TARGET/public/central-ui"
  rsync -a --delete dist-central/ "$TARGET/public/central-ui/"
  echo 'Central frontend refreshed. Database, .env and backend untouched.'
  exit 0
fi
if [[ "$MODE" == "--update" ]]; then
  # Only central source files, never local .env, data, vendor, logs, storage or cache.
  # Stop the central server before this operation. No deletion of backend source files.
  for folder in app bootstrap config database routes tests; do
    rsync -a --exclude='cache/' --exclude='.env*' --exclude='*.sqlite*' --exclude='*.sql*' "$ROOT/backend/central/$folder/" "$TARGET/$folder/"
  done
  cp "$ROOT/backend/central/.env.example" "$ROOT/backend/central/phpunit.xml" "$TARGET/"
  mkdir -p "$TARGET/public/central-ui"
  rsync -a --delete dist-central/ "$TARGET/public/central-ui/"
  echo 'Central edition updated. Existing .env, private storage, vendor and database preserved. Run migrations in releases/central.'
  exit 0
fi
mkdir -p "$ROOT/releases"
STAGING="$(mktemp -d "$ROOT/releases/.central.XXXXXX")"
trap 'rm -rf "$STAGING"' EXIT
# Explicit allow-list: no client modules, tenant migrations, .env, storage, SW or credentials.
mkdir -p "$STAGING"/{config,public/central-ui,bootstrap/cache,storage/app/private,storage/framework/{cache/data,sessions,views},storage/logs,tests}
cp "$ROOT/backend/artisan" "$ROOT/backend/composer.json" "$STAGING/"
for file in app cache filesystems hashing logging; do cp "$ROOT/backend/config/$file.php" "$STAGING/config/"; done
cp "$ROOT/backend/public/index.php" "$ROOT/backend/public/.htaccess" "$STAGING/public/"
for folder in app bootstrap config database routes tests; do
  rsync -a --exclude='.env*' --exclude='*.sqlite*' --exclude='*.sql*' "$ROOT/backend/central/$folder/" "$STAGING/$folder/"
done
cp "$ROOT/backend/central/.env.example" "$ROOT/backend/central/phpunit.xml" "$STAGING/"
if [[ -f "$ROOT/backend/composer.lock" ]]; then cp "$ROOT/backend/composer.lock" "$STAGING/"; fi
if find "$STAGING" -type l -print -quit | grep -q .; then echo 'Unexpected symlink in central release.' >&2; exit 1; fi
cp -R dist-central/. "$STAGING/public/central-ui/"
# Central dependencies match the existing Laravel project; install in the release, not the client.
printf 'central\n' > "$STAGING/.pg-central-release"
chmod +x "$STAGING/artisan"
mv "$STAGING" "$TARGET"
trap - EXIT
printf '\nCentral edition generated: %s\n' "$TARGET"
printf 'Follow docs/STAGE1_CENTRAL_SETUP.md to configure the separate database and administrator.\n'
