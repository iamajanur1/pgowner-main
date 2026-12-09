#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/frontend"
npm run build
mkdir -p "$ROOT/backend/public/app"
rsync -a --delete dist/ "$ROOT/backend/public/app/"
printf '\nFrontend deployed to backend/public/app.\n'
