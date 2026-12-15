#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$ROOT/releases/central"
MODE="${1:-}"
case "$MODE" in
  ''|--no-build|--build-only) ;;
  *) echo 'Usage: bash scripts/run-landing.sh [--no-build|--build-only]' >&2; exit 1 ;;
esac
if [[ ! -f "$TARGET/.pg-central-release" || ! -f "$TARGET/.env" || ! -f "$TARGET/vendor/autoload.php" ]]; then
  echo 'Existing configured central release required. This script does not create or reset it.' >&2
  exit 1
fi
if [[ "$MODE" != --build-only ]] && command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:8002 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Port 8002 is already in use. Stop the existing central server with Ctrl+C first.' >&2
  exit 1
fi
if [[ "$MODE" != --no-build ]]; then
  bash "$ROOT/scripts/build-central.sh" --frontend-only
fi
if [[ "$MODE" == --build-only ]]; then exit 0; fi
if [[ ! -f "$TARGET/public/central-ui/index.html" ]]; then echo 'Build the landing page first.' >&2; exit 1; fi
printf '\nLanding page: http://127.0.0.1:8002/\nCentral admin: http://127.0.0.1:8002/admin\n\n'
cd "$TARGET"
exec php artisan serve --host=127.0.0.1 --port=8002
