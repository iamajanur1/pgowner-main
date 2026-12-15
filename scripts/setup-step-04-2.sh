#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
CENTRAL="$ROOT/releases/central"
[[ -f "$CENTRAL/.pg-central-release" && -f "$CENTRAL/.env" && -f "$CENTRAL/config/pg-update-public.pub" && -f "$CENTRAL/app/Http/Controllers/UpdateRegistryController.php" ]] || { echo 'Complete Step 04 pilot setup first.' >&2; exit 1; }
# Central must be stopped; do not interrupt an in-progress installation.
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:8002 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Stop the central server on port 8002 before setup.' >&2; exit 1
fi
php "$ROOT/tests/step42-audience.php"
# Build first, so a type or dependency error cannot change the live database.
bash scripts/build-central.sh --frontend-only
FILES=(app/Http/Controllers/UpdateRegistryController.php app/Services/ReleaseAudience.php routes/updates.php database/migrations/2026_12_16_000002_add_release_distribution_and_feature_catalogue.php tests/Feature/ReleaseAudienceTest.php)
for f in "${FILES[@]}"; do php -l "backend/central/$f" >/dev/null; done
BACKUP="$(mktemp -d "$CENTRAL/storage/app/private/step42-source.XXXXXX")"
chmod 700 "$BACKUP"
for f in "${FILES[@]}"; do
  if [[ -f "$CENTRAL/$f" ]]; then mkdir -p "$BACKUP/$(dirname "$f")"; cp "$CENTRAL/$f" "$BACKUP/$f"; fi
  mkdir -p "$CENTRAL/$(dirname "$f")"
  cp "backend/central/$f" "$CENTRAL/$f"
done
(cd "$CENTRAL" && php artisan config:clear && php artisan migrate --force && php artisan optimize:clear)
echo 'Step 04.2 installed. Existing release records, signing keys and demo version preserved.'
echo 'Start central: bash scripts/run-landing.sh --no-build'
