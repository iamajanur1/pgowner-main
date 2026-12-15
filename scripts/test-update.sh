#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)";cd "$ROOT/releases/pwa-demo"
case "${1:-}" in
  '') php artisan pg:updates-run;;
  --watch) echo 'Local update worker active. Ctrl+C to stop.'; while true; do php artisan pg:updates-run; sleep 15; done;;
  *) echo 'Usage: bash scripts/test-update.sh [--watch]' >&2; exit 1;;
esac
