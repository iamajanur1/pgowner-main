#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central && "$NAME" != demo ]] || { echo 'Usage: bash scripts/update-pwa-client.sh <existing-release>' >&2; exit 1; }
TARGET="$ROOT/releases/$NAME"
[[ -d "$TARGET" && ! -L "$TARGET" && -f "$TARGET/artisan" && -f "$TARGET/.env" && -f "$TARGET/app/Http/Controllers/ProductionController.php" && ! -f "$TARGET/.pg-central-release" ]] || { echo 'Initialized client release required.' >&2; exit 1; }
[[ -f "$ROOT/backend/public/app/index.html" ]] || { echo 'Build the master frontend first.' >&2; exit 1; }
# Keep the client's environment, key, database, vendor, private files and all other backend modules.
for file in app/Http/Controllers/ProductionController.php config/session.php; do
    cp "$ROOT/backend/$file" "$TARGET/$file"
done
mkdir -p "$TARGET/public/app" "$TARGET/public/icons"
rsync -a --delete "$ROOT/backend/public/app/" "$TARGET/public/app/"
for icon in pg-192.png pg-512.png pg-maskable-512.png; do cp "$ROOT/backend/public/icons/$icon" "$TARGET/public/icons/$icon"; done
printf 'PG Owner PWA identity updated in %s. Clear configuration cache before restart.\n' "$TARGET"
