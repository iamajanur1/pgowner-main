#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$ROOT/releases/pwa-demo"
cd "$TARGET"
[[ -f .env && ! -L .env && -f vendor/autoload.php ]] || { echo 'Initialize the private demo release first.' >&2; exit 1; }
php artisan config:clear
# Validate actual Laravel configuration, not just the text in .env.
php <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$db = Illuminate\Support\Facades\DB::connection();
if (!$app->environment('local') || $db->getDriverName() !== 'mysql'
    || $db->getDatabaseName() !== 'pg_manager_pwa_demo'
    || !in_array($db->getConfig('host'), ['127.0.0.1', 'localhost'], true)
    || config('software_support.mode') !== 'demo'
    || config('pg.public_demo') || !config('pg.demo_enabled')
    || Illuminate\Support\Facades\DB::table('users')->exists()
    || Illuminate\Support\Facades\DB::table('buildings')->exists()) {
    fwrite(STDERR, "Refusing seed: use only the empty local private demo database.\n"); exit(1);
}
echo "Verified isolated private demo database.\n";
PHP
php artisan pg:demo
# Disable seeding only after success, without touching other environment values.
node - <<'JS'
const fs=require('fs'); const file='.env';
const text=fs.readFileSync(file,'utf8').replace(/^PG_DEMO_ENABLED=.*$/gm,'PG_DEMO_ENABLED=false');
fs.writeFileSync(file,text);
JS
php artisan config:clear
