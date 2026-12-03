# SUMAH Commerce — merchant admin

Arabic-first (RTL) single-page admin for SUMAH Commerce stores. Built against
[`docs/API.md`](../docs/API.md), which is the source of truth for every endpoint,
field name, role rule and error shape.

Stack: Vite 7 · SolidJS 1.9 · TypeScript (strict) · `@solidjs/router` · Tailwind CSS v4 ·
Kobalte (headless a11y primitives) · `@thisbeyond/solid-dnd` · `lucide-solid` · Tajawal (bundled).

## Run

```bash
npm install
npm run dev          # http://signal.localhost:5174/admin/
npm run typecheck    # tsc for src/ and vite.config.ts
npm run build        # → dist/ (served by the backend under /admin/)
```

The backend must be running on `127.0.0.1:8080`. The store (tenant) is resolved from the
`Host` header only, so open the admin on a store host such as
**http://signal.localhost:5174/admin/** (`*.localhost` resolves to 127.0.0.1 in modern
browsers). The dev proxy forwards `/api`, `/media` and every non-`/admin` path (the storefront,
used by the Studio preview iframe) with `changeOrigin: false`, so the original Host reaches the
backend.

With `SUMAH_DEMO=1` on the backend, the login page's "دخول تجريبي / Demo" button
(`/api/v1/auth/demo`) signs in as the demo store owner.

## Structure

```
src/
  api/          types.ts (API.md types, 1:1) · client.ts (typed fetch client + ApiError)
  i18n/         ar.ts (default, defines the keys) · en.ts · index.ts (t(), locale, dir)
  lib/          money · format (dates, Baghdad TZ) · governorates · debounce · query
                (createQuery) · action (createAction) · params (URL filters) · session (me,
                roles) · notifications · theme · contrast
  components/
    ui/         Button, Input/Textarea/Field, Select (+pill), Badge, StatusPill, Avatar/PersonCell,
                Card/PageHeader, KpiCard/DeltaPill, DataTable/RowMenu/Thumb, RuleCard/RuleGroup,
                Sheet, Modal/ConfirmDialog, EmptyState/ErrorState, Skeleton, Pagination,
                MoneyInput, DateRange, ImageUploader/ImageField, MediaLibrary, Switch, TabStrip,
                Chips, SortableList, Toast, QueryView, icons
    layout/     Shell, Sidebar (NavLink, store card, ThemeSwitch), TopBar, BottomBar,
                CommandPalette, NotificationsMenu, UserMenu, Logo, nav.ts (role-aware nav)
    charts/     AreaChart (line over striped gradient field), GaugeCard (radial ticks),
                FunnelChart, BarList — all hand-rolled SVG/CSS
  pages/<feature>/   one folder per feature; every route is lazy-loaded (routes.tsx)
public/
  boot.js       sets lang/dir/theme before first paint (external so a strict CSP allows it)
  brand/        SUMAH logos (unchanged copies)
```

## Conventions

- **Money** is always an integer in minor units. Display with `formatMoney(minor, currency)`
  (IQD → `25,000 د.ع`, USD → `$12.50`); edit with `MoneyInput`, which parses by string and
  only emits integers. The UI never adds money up: totals, profit and quotes come from the server.
  Responses without a `currency` field use the store currency from `/auth/me`.
- **Results**: mutations go through `createAction`, which shows a success toast only after a
  2xx and otherwise shows the server's `error.message`. Forms disable submit while pending and
  validate inline. Destructive actions use `ConfirmDialog`.
- **Data loading**: `createQuery(source, fetcher)` never throws on read; pages render
  skeleton → error with retry → content via `QueryView`. List filters live in the URL
  (`useListParams`), so lists are linkable and survive reloads. Detail drawers use `?id=`.
- **Errors**: `api/client.ts` throws `ApiError { status, code, message, field }`; a 401 sends
  the user to `/admin/login?next=…`.
- **Optimistic locking**: orders and studio send `version`; a `409` reloads the latest copy.
- **Roles**: `nav.ts` and `routes.tsx` hide what `me.role` can't use (sales: dashboard,
  orders, customers, read-only catalog/inventory; manager+: everything else; owner: team
  changes). The server enforces the same rules.
- **RTL**: logical utilities only (`ps/pe/ms/me/start/end`), `dir` follows the locale.
  Western digits everywhere (`Intl` with `nu-latn`). Dates/filters use Asia/Baghdad.
- **i18n**: add a key to `ar.ts` first; `en.ts` is typed against it, so a missing English
  string is a type error.
- **Design tokens**: every color, radius and shadow is a CSS variable at the top of `app.css`
  (`[data-theme=dark]` overrides), exposed to Tailwind through `@theme`. Utilities: `surface-card`
  (borderless 22px card) and `bg-ink` (near-black → navy pill, inverted in dark mode).
  Status colors: blue = pending/confirmed, amber = preparing/ready, violet = out for delivery,
  emerald = delivered, rose = cancelled/rejected/returned (`StatusPill`).
- **Theme**:
  Light/dark and language are toggled from the user menu and persisted in `localStorage`.
- Keep files small (< ~300 lines); no `any`.

## Contract decisions

Places where `docs/API.md` was silent and the admin picked a behaviour:

- `DELETE` endpoints: the response body is ignored; any 2xx counts as success.
- `GET /admin/promotions`, `/admin/team`, `/admin/media`, `/admin/categories`,
  `/admin/delivery-zones`, movements: treated as plain arrays (not `{ items, total }`).
- Customer `totalSpent`, inventory `cost`, promotion `value`/`minSubtotal`, expense and
  delivery-zone amounts carry no `currency`; the store currency from `/auth/me` is used.
- `/store/quote` is called at `/api/v1/store/quote`.
- New Studio sections get a client-generated UUID `id`.
- Dashboard deltas compare the second half of `series` with the first half of the same range
  (labelled as such); KPIs without a series show the range instead of a delta. The funnel and
  completion gauge are derived from `statusCounts` (counts only).
- Staff order with a custom delivery fee: the quote does not know the override, so the summary
  shows the custom fee and says the final total is computed on creation (no client-side sum).
- The staff-order product picker searches `/admin/inventory` (variant-level, includes stock);
  prices come from the live quote.
