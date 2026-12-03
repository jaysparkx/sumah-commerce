# Architecture

SUMAH Commerce is a multi-tenant store platform. Each merchant gets a storefront on its own
hostname, a merchant dashboard, and an API.

All of it is served by **one Rust binary** in front of **one PostgreSQL database**. Nothing is
hosted by a third party: there is no Supabase, no Vercel and no serverless runtime.

```
                    ┌──────────────────────── sumah (Rust, axum/tokio) ────────────────────────┐
browser ── Caddy ──►│ web/       storefront HTML (Askama) + /static (store.css, store.js)      │
 (TLS, domains)     │ admin/     SolidJS SPA, built to static files and served at /admin/      │
                    │ api/       JSON API /api/v1 (contract: docs/API.md)                      │
                    │ commerce/  pricing · checkout · orders state machine · catalog          │
                    │ tenancy    Host header → store (cached)   auth  sessions + roles         │
                    │ core_bridge  SUMAH Core: identity, domains, provisioning, summaries      │
                    └───────────────┬──────────────────────────────────────────────────────────┘
                                    │ sqlx pool, one transaction per request
                              PostgreSQL 16 — normalised tables, store_id on every row,
                              row-level security keyed on `app.store_id`
```

## Crates and folders

| Path | Responsibility | Depends on |
|---|---|---|
| `crates/sumah-domain` | Pure rules: money, order state machine, promotion and cart pricing, Iraqi phones and governorates, slugs. No I/O; unit-tested. | serde |
| `crates/sumah-server/src/tenancy.rs` | Resolves the store from the `Host` header only, with a 15 s cache. | db |
| `…/auth.rs` | Opaque session tokens (stored as SHA-256), Argon2 passwords, `Auth` extractor, role checks (`owner > manager > sales`). | tenancy |
| `…/commerce/` | **The only place that changes money or stock.** `pricing` quotes, `orders::place` checks out, `orders::transition` moves orders between states, `catalog` saves products and variants. | domain, db |
| `…/api/` | Thin HTTP handlers: validate input, call `commerce`, shape JSON. One file per area. | commerce |
| `…/web/` | Server-rendered storefront and platform pages. Read-only except through `store.js` → `/api/v1/store/*`. | commerce read models |
| `…/core_bridge.rs` | Every call to and from SUMAH Core. Disabled unless all four keys are set. | — |
| `migrations/` | Schema in SQL, applied automatically at start. | — |
| `admin/` | Merchant dashboard (SolidJS + Vite + Tailwind v4), typed client generated from `docs/API.md`. | API |

## Invariants (enforced in code and tests)

1. **Tenant isolation.**
   - Every tenant query filters on `store_id`.
   - Every tenant transaction is opened with `db::tenant_tx`, which sets `app.store_id`, so PostgreSQL row-level security is a second wall. `FORCE ROW LEVEL SECURITY` makes this apply even to the table owner.
   - Sessions only validate on the host that created them.
2. **Money is integer minor units plus a currency.** IQD and USD are never mixed. There is no floating point anywhere in a money path.
3. **Prices, discounts, stock and totals are computed only on the server.** Checkout locks the affected variant rows (`FOR UPDATE`, in a stable order) and reserves stock in the same transaction. Concurrent buyers of the last unit get `409`; this is covered by tests.
4. **Idempotent order creation**, per `(store_id, idempotency_key)`.
5. **Orders follow an explicit state machine.**
   - Cancel, reject and return restock the items.
   - Delivered marks the order paid.
   - Every change writes an `order_events` row; staff edits use optimistic `version` checks.
6. **Every stock change writes an `inventory_movements` row**: sale, cancel, return, restock, correction or damage.
7. **The UI reports success only after a 2xx.** Errors carry an Arabic `message`, which the UI shows as-is.
8. **CSRF.** Mutating requests must send `X-Requested-With: sumah`, and CORS is never enabled. The cookie is `HttpOnly; SameSite=Lax`.

## Performance notes

- Store resolution is cached. Each request runs one pooled transaction, and the hot queries hit indexes on `(store_id, …)`.
- Storefront pages render in roughly 2–10 ms locally and ship about 7 KB of HTML, plus one stylesheet and one script, both under 20 KB.
- Checkout contention is per variant row, not per store. Two customers of the same store only wait for each other if they buy the same variant.
- Reports aggregate in SQL. Dates are Baghdad business days (UTC+3).

## Extending

- **New payment method** (ZainCash, Qi Card, eWAY BNPL):
  - add a provider behind `commerce::orders` that runs inside the checkout transaction;
  - keep `payment_method` / `payment_status` on the order;
  - add webhooks under `/api/v1/payments/<provider>`.
- **New Studio section:**
  1. add the type to `api/setup.rs::SECTION_TYPES`;
  2. add a `SectionView` variant and template branch in `web/`;
  3. add the props form in `admin/src/pages/studio`.
- **Background work** (WhatsApp/SMS sending, exports): add a `jobs` table and a `sumah worker` subcommand. Keep it out of the request path.
