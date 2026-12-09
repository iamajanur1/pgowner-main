# PG Manager — Phase 2 / v0.2.0-phase2

BrightForge Labs • White-label, single-business deployment • React / Vite / TypeScript + Laravel 12 / MySQL.

This is a **source-code checkpoint**, not a hosted or verified production release. The environment used to generate it lacked Composer, MySQL, dependency registry access and PDO database drivers. PHP source lint and TypeScript syntax transpilation were performed; the full dependency build, migrations and integration tests require your machine. Do not deploy with real tenant data before validation.

## 1. Requirements (macOS)

- PHP 8.2+ with extensions required by Laravel (including PDO MySQL, mbstring, XML, cURL, fileinfo, OpenSSL); SQLite driver for the isolated automated test suite.
- Composer 2, Node 22 LTS (or compatible), npm, MySQL 8+, and rsync.
- A local MySQL server. Create a fresh database `pg_manager` in phpMyAdmin or the MySQL command line. Use a dedicated least-privilege database account for production.

## 2. Backend setup

Open Terminal in this extracted directory:

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Edit `backend/.env` to match your MySQL database name, host, port, username and password. The default host is `127.0.0.1`; your local setup may use another port or socket.

```bash
php artisan migrate
php artisan pg:owner owner@example.com --name="PG Owner"
php artisan serve --host=localhost --port=8000
```

The owner command prompts twice for a password (minimum 8 characters; 12 or more recommended). No default credentials or sample tenants are created. Use an email you control. Leave this terminal running.

## 3. Frontend setup

Open another Terminal tab in the extracted project directory:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (not 127.0.0.1). Vite forwards `/api` and `/branding` to Laravel on port 8000. Same-origin browser sessions and CSRF protection are used; no separate Node server is needed in production.

## 4. First-run walkthrough

1. Sign in with the owner account you created.
2. Properties → Buildings → add a building, then add floor, room and beds in that order.
3. Tenants → Add tenant → enter a fictional 10-digit Indian mobile number, an initial PIN, a vacant bed, agreed monthly rent and deposit. The latter two are not a payment record yet.
4. Bed map → choose an occupied or vacant bed. Occupancy changes when a tenant is admitted or transferred.
5. Team & access → create a manager assigned to one building. Verify that the manager sees only that building and cannot edit business settings.
6. Sign out → Tenant → enter the newly created mobile and temporary PIN → change PIN → view stay details.
7. Settings → set business name, tagline, colour, logo, due day and deposit default; toggle light/dark mode.

## 5. Verify locally (before Phase 2)

Backend (`cd backend`):

```bash
php artisan route:list
php artisan test
# If the artisan test command is unavailable:
./vendor/bin/phpunit
```

The test configuration forces in-memory SQLite, never the production DB. Run MySQL smoke tests manually on a dedicated test database as well; SQLite does not reproduce MySQL concurrency behavior.

Frontend (`cd frontend`):

```bash
npm run test
npm run build
```

Then at project root:

```bash
bash scripts/build.sh
```

Open http://localhost:8000 to verify Laravel serves the same frontend directly. No Vite server is necessary for this step. See `docs/TEST_CHECKLIST.md` for acceptance checks. Commit `composer.lock` and `package-lock.json` after successful installation; neither could be generated here.

## 6. Git checkpoint

After local tests pass, initialize a repository from the project root and commit all code and generated lockfiles:

```bash
git init
git add .
git commit -m "Phase 1: property and identity foundation"
git tag v0.1.0-phase1
```

Do not commit `.env`, `vendor`, `node_modules`, logs, tenant files or built assets. Before Phase 2, share the actual repository or current archive and any local fixes. Phase 2 will add or modify only necessary files, with incremental migrations; do not rerun destructive migration commands.

## 7. Shared-hosting model

Choose a provider that supports PHP 8.2+, MySQL, HTTPS, configurable document root, Composer (or uploaded dependencies), writable private directories, and Cron. Build React locally; deploy its static output with Laravel. Configure the website document root to **backend/public**, never the repository or Laravel root. If a provider cannot isolate the public root, use another suitable plan. See `docs/DEPLOYMENT_GUIDE.md`.

## Scope boundary

Phase 2 adds rent billing, UPI submissions, receipt printing, move-out and deposit records. Aadhaar upload, eSign, public listings, advanced tenant self-service, automated backups and installable offline PWA remain deferred. See docs/PHASE2_UPGRADE.md for upgrades and limitations. See the feature checklist for exact status. The UI does not invent financial or demo records.
