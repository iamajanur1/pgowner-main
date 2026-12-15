#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-}"
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && "$NAME" != central && "$NAME" != demo ]] || { echo 'Usage: bash scripts/update-step-one-client.sh pwa-demo' >&2; exit 1; }
TARGET="$ROOT/releases/$NAME"
[[ -d "$TARGET" && ! -L "$TARGET" && -f "$TARGET/.env" && -f "$TARGET/artisan" && ! -f "$TARGET/.pg-central-release" && -f "$ROOT/backend/public/app/index.html" ]] || { echo 'Existing initialized client and freshly built frontend required.' >&2; exit 1; }
# Insert only the new routes; never replace client-specific routes or configuration.
node --input-type=module - "$TARGET/routes/web.php" <<'JS'
import fs from 'node:fs';
const file=process.argv[2], src=fs.readFileSync(file,'utf8');
const anchor="            Route::get('/my-invoices', 'tenantIndex');";
const routes="\n            Route::post('/deposit-submit', 'submitDeposit');\n            Route::post('/deposit-payments/{id}/review', 'reviewDeposit')->whereNumber('id');";
if(src.includes("'/deposit-submit'")){if(!src.includes("'/deposit-payments/{id}/review'"))throw Error('Partial routes');}
else {if(src.split(anchor).length!==2)throw Error('Unexpected routes; stop and inspect.');fs.writeFileSync(file,src.replace(anchor,anchor+routes));}
JS
for file in app/Http/Controllers/FinanceController.php app/Http/Controllers/BusinessController.php database/migrations/2026_12_15_000006_create_deposit_payment_claims.php; do cp "$ROOT/backend/$file" "$TARGET/$file"; done
rsync -a --delete "$ROOT/backend/public/app/" "$TARGET/public/app/"
echo "Updated $NAME source and frontend. Run migrations before restarting. Database, key and .env untouched."
