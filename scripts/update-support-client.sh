#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central && "$NAME" != demo ]] || { echo 'Usage: bash scripts/update-support-client.sh <existing-client-release>' >&2; exit 1; }
TARGET="$ROOT/releases/$NAME"
[[ -f "$TARGET/artisan" && -f "$TARGET/.env" && -f "$TARGET/app/Services/SoftwareSupport.php" && ! -f "$TARGET/.pg-central-release" && ! -L "$TARGET" ]] || { echo 'Existing initialized Stage 2 client release required.' >&2; exit 1; }
[[ -f "$ROOT/backend/public/app/index.html" ]] || { echo 'Build the master frontend first: bash scripts/build.sh' >&2; exit 1; }
# Update only the changed client support source and compiled frontend. No .env,
# migrations, application keys, database data, private storage or vendor changes.
for file in app/Services/SoftwareSupport.php app/Http/Controllers/SoftwareSupportController.php routes/software-support.php; do
    cp "$ROOT/backend/$file" "$TARGET/$file"
done
mkdir -p "$TARGET/public/app"
rsync -a --delete "$ROOT/backend/public/app/" "$TARGET/public/app/"
printf 'Support update installed in %s. Clear its Laravel cache before restarting.\n' "$TARGET"
