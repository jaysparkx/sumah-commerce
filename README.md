# SUMAH Commerce · سُمعة

An Arabic-first, multi-tenant e-commerce platform for Iraqi merchants, in the spirit of Shopify, Salla and Zid. Each store has:

- a fast storefront on its own domain;
- cash-on-delivery checkout;
- delivery fees by governorate;
- stock that is never oversold;
- order handling with WhatsApp messages for the courier;
- promotions, expenses and real profit reports;
- a drag-and-drop home page editor (Studio).

It is a ground-up rebuild of SUMAH Store. One Rust binary and PostgreSQL run everything, fully self-hosted.

| Layer | Tech |
|---|---|
| Server, API, storefront HTML | Rust: axum, tokio, sqlx, Askama |
| Merchant dashboard | SolidJS, Vite, TypeScript, Tailwind CSS v4, Kobalte |
| Database | PostgreSQL 16 with row-level security |
| Deploy | Docker, Caddy, Coolify |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [docs/API.md](docs/API.md) for the API contract.

## Run locally

**[docs/RUNNING.md](docs/RUNNING.md)** has the full step-by-step guide, a copy-paste setup prompt for AI coding assistants, and troubleshooting. Short version:

Requirements: Rust (stable), Node 22, PostgreSQL 16.

The database role must be a **normal role that owns the database**, not a superuser; the server refuses to start otherwise, because superusers bypass row-level security.

```sh
psql -U postgres -c "CREATE ROLE sumah_app LOGIN PASSWORD 'change-me';" \
                 -c "CREATE DATABASE sumah_commerce OWNER sumah_app;"
cp .env.example .env                       # then set DATABASE_URL=postgresql://sumah_app:change-me@127.0.0.1:5432/sumah_commerce
npm --prefix admin ci && npm --prefix admin run build
./scripts/fonts.sh                         # copies the self-hosted Tajawal font
set -a && . ./.env && set +a               # the server reads environment variables, not the .env file
cargo run -p sumah-server -- seed-demo     # migrates and creates the demo stores
cargo run -p sumah-server -- serve
```

Then open:

| URL | What |
|---|---|
| http://localhost:8080 | Platform page: demo stores, **Open demo dashboard**, create a store |
| http://signal.localhost:8080 | Demo electronics store "إشارة" |
| http://crumb.localhost:8080 | Demo bakery "مخبز السنبلة" |
| http://signal.localhost:8080/admin/ | Merchant dashboard |

Browsers resolve `*.localhost` to your machine, so no hosts-file edits are needed.

The **Open demo dashboard** button (`/api/v1/auth/demo`) only works when `SUMAH_DEMO=1`. Leave it off in production. All demo data is synthetic.

To develop the dashboard with hot reload, run `npm --prefix admin run dev` and open http://signal.localhost:5174/admin/. Vite forwards API calls to the Rust server and keeps the `Host` header intact.

## Test

```sh
cargo fmt --all --check && cargo clippy --all-targets -- -D warnings
TEST_DATABASE_URL=postgresql://…/sumah_test cargo test   # use a disposable database
npm --prefix admin run typecheck && npm --prefix admin run build
```

The integration tests drive the real router against PostgreSQL. They cover:

- concurrent checkouts racing for the last units (no overselling);
- idempotent checkout with server-side pricing;
- tenant isolation, including row-level security;
- the order state machine with restocking;
- the CSRF guard.

## Deploy

```sh
docker compose -f deploy/compose.yml up -d --build
```

This runs PostgreSQL, the `sumah` server and Caddy for TLS. Set `SUMAH_STORE_DOMAIN`, `SUMAH_PLATFORM_HOST`, `POSTGRES_PASSWORD` and `APP_DB_PASSWORD`.

**The server must connect as a normal role, not a superuser.** PostgreSQL superusers and `BYPASSRLS` roles skip row-level security, so `sumah serve` refuses to start as one. Compose creates the `sumah_app` role for this.

To have stores provisioned by **SUMAH Core** (repo `Sumah-Platform`), set its four 64-hex service keys. Identity, subscriptions and domains then come from Core:

- login via the PKCE bridge at `/api/auth/bridge/*`;
- provisioning via `POST /api/internal/v1/workspaces`;
- metrics via `GET /api/internal/v1/summaries`.

## Repository map

```
crates/sumah-domain   pure business rules (money, orders, pricing, Iraq)
crates/sumah-server   HTTP server: api/, commerce/, web/, tenancy, auth, core_bridge
migrations/           SQL schema (applied on start)
admin/                SolidJS merchant dashboard
deploy/               docker compose + Caddyfile
docs/                 ARCHITECTURE.md, API.md
```
