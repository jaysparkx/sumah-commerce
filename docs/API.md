# SUMAH Commerce API v1

Base path `/api/v1`. JSON in and out, `camelCase` fields. The tenant (store) is resolved **only from the `Host` header** (`signal.localhost:8080` → store `signal`); clients never send a store ID.

## Conventions

- **Money:** every amount is an integer in minor units of the store currency.
  - IQD has no minor unit, so `25000` means 25,000 IQD.
  - USD is in cents.
  - Every response that carries money also carries `currency` (`"IQD"` or `"USD"`).
  - Clients never compute totals; they display what the server returns.
- **Dates:** ISO 8601 UTC strings. Date-only filters use `YYYY-MM-DD` and are interpreted in Asia/Baghdad (UTC+3).
- **Errors:** non-2xx responses have the body `{ "error": { "code": "snake_case", "message": "Arabic, human readable", "field": "optional" } }`.
  - `400 invalid_input`, `401 unauthenticated`, `403 forbidden`, `404 not_found`, `409 conflict` (stale `version`, invalid transition, out of stock), `422 business_rule`, `429 rate_limited`.
  - **The UI shows success only on 2xx. On any other status it shows `error.message`.**
- **Lists:** `?page=1&pageSize=25` returns `{ "items": [...], "total": 123 }`.
- **Auth:** HttpOnly cookie `sumah_session`, scoped to the store host. Mutating requests must carry the header `X-Requested-With: sumah` (CSRF guard).
- **Optimistic locking:** editable aggregates (orders, studio) return `version: number`. Send it back; a mismatch returns `409 conflict`.
- **Idempotency:** order creation accepts `idempotencyKey` (UUID). Repeating the same key returns the same order.
- **Roles:** `owner` > `manager` > `sales`.
  - `sales` can only use the dashboard, orders, customers, and the read-only catalog/inventory.
  - Settings, team, studio, expenses, reports and promotions require `manager` or above.
  - Team changes and ownership require `owner`.

## Shared types

```ts
type Currency = "IQD" | "USD"
type Role = "owner" | "manager" | "sales"
type OrderStatus = "pending" | "confirmed" | "preparing" | "ready" | "out_for_delivery"
                 | "delivered" | "cancelled" | "rejected" | "returned"
type PaymentStatus = "unpaid" | "paid" | "refunded"
type Channel = "web" | "staff"

interface OrderSummary {
  id: string; number: number; status: OrderStatus; paymentStatus: PaymentStatus
  customerName: string; phone: string; governorate: string
  total: number; currency: Currency; itemCount: number; channel: Channel; createdAt: string
}
interface OrderLine { id: string; variantId: string | null; productTitle: string; variantTitle: string; sku: string;
  unitPrice: number; unitCost: number; quantity: number; lineTotal: number; image: string | null }
interface OrderEvent { id: string; kind: "created" | "status" | "edited" | "note"; fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null; actorName: string; note: string; createdAt: string }
interface Order extends OrderSummary {
  publicId: string; address: string; notes: string
  subtotal: number; discount: number; deliveryFee: number; promoCode: string | null
  deliveryCost: number; extraCost: number; cogs: number; grossProfit: number
  lines: OrderLine[]; events: OrderEvent[]; allowedTransitions: OrderStatus[]
  trackingUrl: string; whatsapp: { customer: string; courier: string }   // ready-made wa.me URLs
  version: number; updatedAt: string
}
interface Variant { id: string; sku: string; title: string; optionValues: string[]; price: number;
  compareAtPrice: number | null; cost: number; available: number; lowStockThreshold: number; position: number }
interface Product { id: string; title: string; slug: string; description: string; status: "draft" | "active" | "archived";
  categoryId: string | null; images: string[]; options: { name: string; values: string[] }[]; variants: Variant[];
  currency: Currency; createdAt: string; updatedAt: string }
interface ProductSummary { id: string; title: string; slug: string; status: Product["status"]; categoryId: string | null;
  categoryName: string | null; image: string | null; priceMin: number; priceMax: number; variantCount: number;
  totalStock: number; currency: Currency }
interface Category { id: string; name: string; slug: string; position: number; hidden: boolean; image: string | null; productCount: number }
interface Section { id: string; type: SectionType; variant?: string; style?: Partial<SectionStyle>; props: Record<string, unknown> }
type SectionType = "hero" | "slideshow" | "categories" | "products" | "banner" | "offer" | "features" | "testimonials"
  | "faq" | "text" | "image" | "gallery" | "video" | "stats" | "logos" | "steps" | "contact" | "spacer"
interface SectionStyle { bg: "none" | "card" | "soft" | "tint" | "primary" | "accent" | "dark"; pad: "none" | "s" | "m" | "l";
  width: "normal" | "narrow" | "wide" | "full"; align: "start" | "center"; hideMobile: boolean; hideDesktop: boolean; hidden: boolean }
interface Layout { theme: StudioTheme; sections: Section[] }
interface StudioTheme { preset: string
  colors: { primary: string; accent: string; background: string; foreground: string; card: string | null }  // #RRGGBB
  font: FontId; headingFont: FontId; radius: "none" | "sm" | "md" | "lg" | "xl"; buttons: "pill" | "rounded" | "square"
  buttonFill: "gradient" | "solid" | "outline"; cards: "shadow" | "border" | "flat"; density: "compact" | "normal" | "airy"
  header: "pill" | "bar" | "centered"; headerSearch: boolean; productRatio: "square" | "portrait" | "landscape"
  productFit: "contain" | "cover"; productColumns: 2 | 3 | 4 | 5; mobileColumns: 1 | 2; headingSize: "s" | "m" | "l" }
type FontId = "tajawal" | "cairo" | "ibm-plex" | "almarai" | "noto-kufi" | "readex" | "el-messiri" | "amiri" | "changa" | "reem-kufi"
```

The server whitelists every theme and style value (unknown values fall back to the default) and only ever emits CSS
variables and class names it generated itself. Background colors in dark themes (luminance < 0.2) switch the storefront
surfaces to dark automatically. Section props (all optional, plain text unless noted; links must start with `/` or `https://`):

| type | variants (first = default) | props |
|---|---|---|
| hero | split, centered, cover, minimal | `eyebrow, title, subtitle, image, ctaLabel, ctaHref, cta2Label, cta2Href, overlay (0–90, cover only)` |
| slideshow | full, card | `autoplay: boolean, items: { title, text, image, ctaLabel, ctaHref }[]` (max 6) |
| categories | tiles, circles, chips, cards | `title, limit (1–24)` |
| products | grid, carousel | `title, subtitle, source: "latest" \| "best" \| "sale" \| "category", categoryId?, limit (1–24), showMore: boolean` |
| banner | overlay, split, gradient | `eyebrow, title, text, image, ctaLabel, ctaHref` |
| offer | dark, accent, light | `eyebrow, title, text, endsAt ("YYYY-MM-DDTHH:MM", empty = no countdown), ctaLabel, ctaHref` |
| features | cards, row, centered | `title, items: { icon, title, text }[]` (max 8) |
| testimonials | cards, centered | `title, items: { name, city, text, rating (1–5) }[]` |
| faq | list, columns | `title, items: { q, a }[]` |
| text | plain, panel | `eyebrow, title, body, ctaLabel, ctaHref` |
| image | rounded, plain | `image, alt, caption, href` |
| gallery | grid, mosaic | `title, columns (2–4), items: { image, caption, href }[]` |
| video | wide, split | `title, text, url` (YouTube; loads only when the visitor presses play) |
| stats | plain, cards | `title, items: { value, label }[]` |
| logos | row, grid | `title, items: { name, image, href }[]` |
| steps | numbered, timeline | `title, items: { title, text }[]` |
| contact | card, band | `title, text, buttonLabel` (WhatsApp/phone come from settings) |
| spacer | space, line | `size (1–3)` |

Feature icons: `truck cash shield star clock phone chat pin tag gift heart leaf sparkle return award users percent check box home lock calendar store flag`.
Layouts saved before variants existed keep working (hero `align: "center"` means the centered variant).

## Auth

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/login` | `{ username, password }` | `Me` + sets cookie |
| POST | `/auth/logout` | — | `{ ok: true }` |
| GET | `/auth/me` | — | `Me` or `401` |
| GET | `/auth/demo` | — | (only when `SUMAH_DEMO=1`) sets the owner session for a demo store, then redirects to `/admin/` |

```ts
interface Me { user: { id: string; name: string; username: string }; role: Role
  store: { id: string; name: string; slug: string; hostname: string; currency: Currency; logoUrl: string | null; storefrontUrl: string } }
```

## Admin (`/admin/...`, requires session)

### Dashboard
`GET /admin/dashboard?range=today|7d|30d|month` returns:
```ts
{ currency, range, kpis: { revenue, orders, avgOrderValue, grossProfit, expenses, netProfit, newCustomers, pendingOrders },
  series: { date: string /*YYYY-MM-DD*/, revenue: number, orders: number }[],
  statusCounts: Record<OrderStatus, number>,
  topProducts: { productId, title, image, quantity, revenue }[],
  lowStock: { variantId, productId, productTitle, variantTitle, available, lowStockThreshold }[],
  recentOrders: OrderSummary[] }
```
Revenue counts delivered orders only; `orders` counts every order created in the range.

### Orders
- `GET /admin/orders?status=&q=&from=&to=&channel=&page=&pageSize=` returns `{ items: OrderSummary[], total, statusCounts }`. `q` matches the order number, customer name or phone.
- `GET /admin/orders/:id` returns `Order`.
- `POST /admin/orders` creates a staff order.
  - Body: `{ customerName, phone, governorate, address, notes, lines: {variantId, quantity}[], promoCode?, deliveryFee?, idempotencyKey }`. A `deliveryFee` sent here overrides the zone fee.
  - Returns `Order`.
- `POST /admin/orders/:id/transition`
  - Body: `{ to: OrderStatus, note?, version }`. Returns `Order`.
  - Returns `409` if the transition is not allowed or `version` is stale.
  - Moving to `delivered` marks the order `paid` (cash on delivery).
  - Moving to `cancelled`, `rejected` or `returned` restocks the items.
- `PATCH /admin/orders/:id`
  - Body: `{ address?, notes?, deliveryCost?, extraCost?, version }`. Returns `Order`.
  - Costs remain editable after delivery.
- `GET /admin/orders/:id/receipt` returns printable HTML for the receipt.

State machine:
```
pending → confirmed | rejected | cancelled
confirmed → preparing | cancelled
preparing → ready | cancelled
ready → out_for_delivery | cancelled
out_for_delivery → delivered | returned
delivered → returned
```

### Catalog
- `GET /admin/categories` returns `Category[]` sorted by position.
- `POST /admin/categories`
  - Body: `{ name, slug?, hidden?, image? }`. Returns `Category`.
- `PATCH /admin/categories/:id`
  - Body: same fields, all optional. Returns `Category`.
- `DELETE /admin/categories/:id`. Its products become uncategorised.
- `POST /admin/categories/reorder`
  - Body: `{ ids: string[] }`.
- `GET /admin/products?q=&categoryId=&status=&page=&pageSize=` returns `{ items: ProductSummary[], total }`.
- `GET /admin/products/:id` returns `Product`.
- `POST /admin/products` creates a product.
  - Body: `ProductInput = { title, slug?, description, status, categoryId, images, options, variants: { id?, sku, optionValues, price, compareAtPrice, cost, lowStockThreshold, initialStock? }[] }`.
  - At least one variant is required. A product without options has exactly one variant with `optionValues: []`.
- `PUT /admin/products/:id`
  - Body: `ProductInput`.
  - Variants are matched by `id`. Variants without an `id` are created. Omitted variants are deleted, or archived if they have orders.
  - Stock changes go through inventory adjust, not this endpoint.
- `DELETE /admin/products/:id` sets status to `archived`.

### Inventory
- `GET /admin/inventory?q=&low=1&page=&pageSize=` returns `{ items: { variantId, productId, productTitle, variantTitle, sku, available, lowStockThreshold, cost, image }[], total }`.
- `POST /admin/inventory/:variantId/adjust`
  - Body: `{ delta: number /* ≠ 0 */, reason: "restock" | "correction" | "damage" | "return" }`. Returns the item.
  - Returns `409` if stock would go negative.
- `GET /admin/inventory/:variantId/movements` returns `{ id, delta, reason, orderNumber | null, actorName, createdAt }[]`.

### Customers
- `GET /admin/customers?q=&page=&pageSize=` returns `{ items: { id, name, phone, orderCount, totalSpent, lastOrderAt, notes }[], total }`.
- `GET /admin/customers/:id` returns the same fields plus `orders: OrderSummary[]`.
- `PATCH /admin/customers/:id`
  - Body: `{ name?, notes? }`.

### Promotions
`GET /admin/promotions`, `POST /admin/promotions`, `PATCH /admin/promotions/:id`, `DELETE /admin/promotions/:id`
```ts
interface Promotion { id; name; code: string | null /* null = automatic */; kind: "percent" | "fixed"; value: number /* percent 1-100 or money */;
  scope: "all" | "category" | "product"; targetId: string | null; minSubtotal: number; startsAt: string | null; endsAt: string | null;
  usageLimit: number | null; usageCount: number; active: boolean }
```
At checkout, the best applicable automatic promotion is applied, unless a valid code gives a larger discount. Promotions don't stack.

### Delivery zones
- `GET /admin/delivery-zones` returns `{ governorate, fee, active }[]`, covering all 19 Iraqi governorates.
- `PUT /admin/delivery-zones`
  - Body: the full list. Returns the list.

### Expenses
- `GET /admin/expenses?from=&to=&page=&pageSize=` returns `{ items: Expense[], total, sum, currency }`.
- `POST /admin/expenses`, `PATCH /admin/expenses/:id`, `DELETE /admin/expenses/:id`.
- `Expense = { id, name, category: "rent" | "salaries" | "utilities" | "marketing" | "supplies" | "delivery" | "other", amount, spentOn: "YYYY-MM-DD", note }`.

### Reports
- `GET /admin/reports?from=&to=` returns:
  ```ts
  { currency, from, to, revenue, orders, delivered, cancelled, returned, avgOrderValue, cogs, deliveryCosts, extraCosts,
    grossProfit, expenses, netProfit, series: { date, revenue, orders, profit }[],
    byCategory: { name, revenue, quantity }[], topProducts: { productId, title, quantity, revenue }[],
    topCustomers: { customerId, name, phone, orders, total }[], byChannel: { channel, orders, revenue }[],
    byGovernorate: { governorate, orders, revenue }[] }
  ```
- `GET /admin/reports/orders.csv?from=&to=` downloads a UTF-8 CSV with a BOM.

### Notifications
- `GET /admin/notifications` returns `{ items: { id, kind: "new_order" | "low_stock" | "order_status", title, body, orderId, readAt, createdAt }[], unread }`.
- `POST /admin/notifications/read`
  - Body: `{ ids?: string[], all?: boolean }`.

### Settings
`GET /admin/settings` and `PUT /admin/settings` use this shape:
```ts
interface StoreSettings { name; tagline; description; phone; whatsapp; email; address; currency: Currency; logoUrl: string | null;
  theme: { primary: string; accent: string; background: string; foreground: string; radius: "none" | "sm" | "md" | "lg"; font: "tajawal" | "ibm-plex" | "cairo" };
  announcement: { enabled: boolean; text: string }; acceptingOrders: boolean; dailyOrderCap: number | null;
  eway: { enabled: boolean };  // eWAY instalments at checkout — DEMO: plans + approval sheet are simulated, the order is placed as usual with the plan in its notes
  socials: { instagram: string; facebook: string; tiktok: string } }
```

### Team (owner only, except `GET`)
- `GET /admin/team` returns `{ userId, name, username, role, createdAt }[]`.
- `POST /admin/team`
  - Body: `{ name, username, password, role }`.
- `PATCH /admin/team/:userId`
  - Body: `{ role }`.
- `DELETE /admin/team/:userId`. The last owner cannot be removed.

### Studio (home page builder)
- `GET /admin/studio` returns `{ draft: Layout, published: Layout | null, version, publishedAt, history: { version, publishedAt }[] }`.
- `PUT /admin/studio/draft`
  - Body: `{ layout: Layout, version }`. Returns the same shape. Returns `409` if `version` is stale.
- `POST /admin/studio/publish` returns the same shape.
- `POST /admin/studio/restore`
  - Body: `{ version }`. Copies that published version into the draft.
- `GET /admin/studio/templates` returns `{ templates: { id, name, category, description, tags, theme, sections }[] }`
  (35 built-in store designs, `{store}` already replaced with the store name). Applying one is a normal draft save.
- Publishing also copies the draft theme into `settings.design`, so every storefront page uses it. `PUT /admin/settings`
  keeps `settings.design` untouched.
- Preview (logged-in manager or owner of that store only, embeddable in an iframe):
  - `/?preview=draft` renders the draft (hidden sections are shown dimmed).
  - `/?preview=template:<id>` renders a built-in template with the store's own products.
- The template catalog lives in `crates/sumah-server/store-templates.json`, generated by `scripts/gen-templates.py`.

### Media
- `POST /admin/media` takes multipart field `file` (image/png, jpeg, webp, at most 5 MB). Returns `{ id, url }`.
- `GET /admin/media` returns `{ id, url, createdAt }[]`.

## Storefront API (public)
- `POST /store/quote`
  - Body: `{ lines: {variantId, quantity}[], promoCode?, governorate? }`.
  - Returns `{ currency, lines: { variantId, productId, productTitle, variantTitle, image, unitPrice, quantity, lineTotal, available, ok }[], subtotal, discount, deliveryFee, total, promo: { code, applied: boolean, message } | null, acceptingOrders }`.
- `POST /store/checkout`
  - Body: `{ customerName, phone, governorate, address, notes?, lines, promoCode?, idempotencyKey }`.
  - Returns `{ number, publicId, trackingUrl }`.
  - Phone format is an Iraqi mobile number: `07XXXXXXXXX`.
- `GET /store/orders/:publicId` returns the tracking view: `{ number, status, createdAt, total, currency, lines: {productTitle, variantTitle, quantity}[], events: {toStatus, createdAt}[] }`.

## Platform (main host, e.g. `localhost:8080`)
- `GET /` is the platform landing page, listing demo stores and a "create store" form.
- `POST /api/v1/platform/signup`
  - Body: `{ storeName, slug, ownerName, username, password, currency }`.
  - Returns `{ adminUrl }`.
  - Only enabled when `SUMAH_OPEN_SIGNUP=1`; otherwise stores come from SUMAH Core provisioning.

### Activity log
- `GET /admin/activity?entity=&page=&pageSize=` returns `{ items: ActivityEntry[], total }`, newest first. Managers and owners only.
  ```ts
  interface ActivityEntry { id: number; actorId: string | null; actorName: string; action: string; entity: string; entityId: string | null; data: Record<string, unknown> | null; createdAt: string }
  ```
- Every admin change writes an entry in the same transaction as the change, so the log and the data can't disagree. Actions:
  - **Orders:** `order.create`, `order.status`, `order.edit`
  - **Products and stock:** `product.create`, `product.update` (includes prices before and after), `product.archive`, `inventory.adjust`
  - **Categories:** `category.*`
  - **Promotions and delivery:** `promotion.save`, `promotion.delete`, `delivery_zones.save`
  - **Expenses:** `expense.*`
  - **Settings and Studio:** `settings.update` (changed keys only), `studio.publish`, `studio.restore`
  - **Team and customers:** `team.add`, `team.role`, `team.remove`, `customer.update`
  - **Media:** `media.upload`

## Rate limits
Abusive traffic gets `429 rate_limited` with an Arabic message saying how long to wait.

| Endpoint | Limit |
|---|---|
| Login | 10/min per IP per store, and 20 per 15 min per account |
| Checkout | 20/min per IP per store |
| Quote | 240/min per IP |
| Order tracking | 120/min per IP |
| Signup | 5/hour per IP |

Behind a reverse proxy, set `SUMAH_TRUST_PROXY=1` so the client IP is read from `X-Forwarded-For`.
