# Running SUMAH Commerce

Two ways to use this file:

- Follow the steps yourself.
- Copy the prompt in the box into an AI coding assistant and let it do the setup.

## Setup prompt (copy as-is)

```text
Set up and run SUMAH Commerce locally from https://github.com/jaysparkx/sumah-commerce.

Stack: Rust server (axum + sqlx) that also renders the storefront, a SolidJS admin built to static files, PostgreSQL 16. Nothing is hosted elsewhere (no Supabase, no Vercel).

1. Prerequisites. Install the missing ones and print their versions:
   - Rust stable (rustup)
   - Node 22 + npm
   - PostgreSQL 16 (on macOS: `brew install postgresql@16`)

2. Clone the repo into a normal folder. On macOS, avoid iCloud-synced folders like ~/Documents; use something like ~/Developer.

3. Database. The app MUST connect as a normal role that owns its database, NOT a superuser. Superusers bypass row-level security, and `sumah serve` refuses to start as one. Run as the Postgres admin:
     CREATE ROLE sumah_app LOGIN PASSWORD '<pick-a-password>';
     CREATE DATABASE sumah_commerce OWNER sumah_app;
   For the tests, also create a disposable database:
     CREATE DATABASE sumah_commerce_test OWNER sumah_app;

4. Config.
   - `cp .env.example .env`
   - Set DATABASE_URL=postgresql://sumah_app:<password>@127.0.0.1:5432/sumah_commerce
   - Keep SUMAH_DEMO=1 and SUMAH_OPEN_SIGNUP=1 for local use.
   - Leave the four SUMAH_*_KEY values empty unless you are connecting SUMAH Core (repo Sumah-Platform).
   - The server reads environment variables, not the .env file, so load it in every shell you use: `set -a && . ./.env && set +a`

5. Build the admin and fonts:
     npm --prefix admin ci && npm --prefix admin run build
     ./scripts/fonts.sh

6. Seed and run. This applies migrations, creates two demo stores with synthetic data, then starts the server:
     cargo run -p sumah-server -- seed-demo
     cargo run -p sumah-server -- serve
   It listens on 127.0.0.1:8080.

7. Open and verify (browsers resolve *.localhost automatically, no hosts-file edits):
   - http://localhost:8080 — platform page. Click "دخول لوحة التحكم التجريبية" to open a demo dashboard.
   - http://signal.localhost:8080 — demo electronics store "إشارة"
   - http://crumb.localhost:8080 — demo bakery "مخبز السنبلة"
   - http://signal.localhost:8080/admin/ — merchant dashboard
   Test this flow: add a product to the cart → checkout → the tracking page loads → the order appears in the admin.

8. Optional dashboard dev mode with hot reload:
     npm --prefix admin run dev
   Then open http://signal.localhost:5174/admin/ while the Rust server keeps running on 8080.

9. Checks. All must pass:
     cargo fmt --all --check
     cargo clippy --all-targets -- -D warnings
     TEST_DATABASE_URL=postgresql://sumah_app:<password>@127.0.0.1:5432/sumah_commerce_test cargo test
     npm --prefix admin run typecheck && npm --prefix admin run build

10. Reset the demo data: drop and recreate the sumah_commerce database (owner sumah_app), then run `seed-demo` again.

Production (optional): `docker compose -f deploy/compose.yml up -d --build`
- Runs Postgres + the server + Caddy for TLS.
- Set POSTGRES_PASSWORD, APP_DB_PASSWORD, SUMAH_STORE_DOMAIN and SUMAH_PLATFORM_HOST.
- Set SUMAH_DEMO=0 and SUMAH_OPEN_SIGNUP=0.

Report what you ran, any errors with their fix, and confirm that each URL in step 7 loads.
```

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `DATABASE_URL is required` | The `.env` file isn't loaded into the shell. Run `set -a && . ./.env && set +a` first. |
| `the database role is a superuser or has BYPASSRLS` | You're connected as `postgres` or another superuser. Create `sumah_app` as in step 3 and use it. |
| `/admin/` shows a blank or 404 page | The admin isn't built yet. Run `npm --prefix admin run build`. |
| Text uses a system font instead of Tajawal | Run `./scripts/fonts.sh` (needs `admin/node_modules`, so run `npm ci` first). |
| `signal.localhost` doesn't resolve | Use Chrome, Edge or Firefox; they resolve `*.localhost` to 127.0.0.1. Some tools such as `curl` may need `-H "Host: signal.localhost:8080" http://127.0.0.1:8080/`. |
| Demo button returns 404 | Set `SUMAH_DEMO=1` in `.env` and reload it into the shell. |
| Port 8080 is busy | Set `SUMAH_LISTEN=127.0.0.1:8090` and `SUMAH_PUBLIC_PORT=8090`. |

## Importing the previous SUMAH Store (Next.js)

```bash
# Connect to the old database as its owner or an admin, so row-level security doesn't hide rows.
sumah import-legacy --source postgresql://OWNER:PASS@HOST:PORT/sumah_store --media-dir /path/to/old/media --dry-run
sumah import-legacy --source postgresql://OWNER:PASS@HOST:PORT/sumah_store --media-dir /path/to/old/media
```

How the import works:
- **One transaction per store:** each store either lands completely or not at all.
- **Reconciled before committing:** order count and order totals must match the old data exactly.
- **Safe to re-run:** stores that were already imported are skipped.
- **Old tracking links keep working:** an old link `/track?q=<id>` redirects to `/track/<id>`.

Not carried over (the import prints a warning for each):
- **Local sales employees:** their passwords can't be converted. Add them again from the Team page, or they come from SUMAH Core.
- **Recipe-based stock:** products that use several ingredients are imported with 0 stock.
- **Shared stock:** for products whose variants share one stock count, the whole count goes on the first variant.

## Backups

The tenant tables enforce row-level security, so **back up as a database admin, not as the app role**:

```bash
BACKUP_DATABASE_URL=postgresql://postgres:PASS@HOST:5432/sumah_commerce SUMAH_MEDIA_DIR=./data/media scripts/backup.sh ./backups
ADMIN_URL=postgresql://postgres:PASS@HOST:5432/postgres APP_ROLE=sumah_app scripts/restore.sh ./backups/sumah-<stamp> sumah_restore_check
```

- **Docker:** set `SUMAH_COMPOSE="docker compose -p sumah -f deploy/compose.yml"` instead of the URLs.
- **What a backup contains:** `database.dump`, `media.tar` and `SHA256SUMS`.
- **Checksums:** restore refuses to run if the checksums don't match.
- **Retention:** the newest 14 backups are kept (change with `KEEP`).
- **Test your backups:** restore into a scratch database regularly and compare order counts and totals.
