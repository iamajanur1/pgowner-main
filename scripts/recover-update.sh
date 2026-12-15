#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; NAME="${1:-pwa-demo}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central ]] || exit 1
cd "$ROOT/releases/$NAME"
[[ ! -f .pg-central-release && -f .env && -f artisan ]] || exit 1
# Same locked worker detects an interrupted installation and restores previous frontend.
php artisan pg:updates-run --recover-only
