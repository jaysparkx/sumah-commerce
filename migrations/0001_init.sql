-- SUMAH Commerce schema v1.
-- Every tenant table carries store_id and is protected by row-level security keyed on
-- the transaction setting `app.store_id` (set by the server for each request).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE stores (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid,
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  hostname        text NOT NULL UNIQUE,
  name            text NOT NULL,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('setup','active','suspended')),
  currency        text NOT NULL DEFAULT 'IQD' CHECK (currency IN ('IQD','USD')),
  locale          text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar','en')),
  managed         boolean NOT NULL DEFAULT false,
  commerce_allowed boolean NOT NULL DEFAULT true,
  product_limit   integer,
  settings        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('owner','manager','sales')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, user_id)
);

CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,
  store_id    uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  core_token  text,             -- managed stores: Core session token, re-validated per request
  core_user   jsonb,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name       text NOT NULL,
  slug       text NOT NULL,
  position   integer NOT NULL DEFAULT 0,
  hidden     boolean NOT NULL DEFAULT false,
  image      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, slug)
);

CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id    uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  title       text NOT NULL,
  slug        text NOT NULL,
  description text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','archived')),
  images      jsonb NOT NULL DEFAULT '[]'::jsonb,
  options     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, slug)
);
CREATE INDEX products_store_status ON products (store_id, status, created_at DESC);

CREATE TABLE variants (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id            uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id          uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku                 text NOT NULL DEFAULT '',
  title               text NOT NULL DEFAULT '',
  option_values       jsonb NOT NULL DEFAULT '[]'::jsonb,
  price               bigint NOT NULL CHECK (price >= 0),
  compare_at_price    bigint CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  cost                bigint NOT NULL DEFAULT 0 CHECK (cost >= 0),
  available           integer NOT NULL DEFAULT 0 CHECK (available >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  position            integer NOT NULL DEFAULT 0,
  archived            boolean NOT NULL DEFAULT false
);
CREATE INDEX variants_product ON variants (product_id, position);
CREATE INDEX variants_store ON variants (store_id);

CREATE TABLE customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name       text NOT NULL,
  phone      text NOT NULL,
  notes      text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, phone)
);

CREATE TABLE promotions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id     uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name         text NOT NULL,
  code         text,
  kind         text NOT NULL CHECK (kind IN ('percent','fixed')),
  value        bigint NOT NULL CHECK (value > 0),
  scope        text NOT NULL DEFAULT 'all' CHECK (scope IN ('all','category','product')),
  target_id    uuid,
  min_subtotal bigint NOT NULL DEFAULT 0 CHECK (min_subtotal >= 0),
  starts_at    timestamptz,
  ends_at      timestamptz,
  usage_limit  integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count  integer NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'percent' OR value <= 100)
);
CREATE UNIQUE INDEX promotions_code ON promotions (store_id, upper(code)) WHERE code IS NOT NULL;

CREATE TABLE delivery_zones (
  store_id    uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  governorate text NOT NULL,
  fee         bigint NOT NULL DEFAULT 0 CHECK (fee >= 0),
  active      boolean NOT NULL DEFAULT true,
  PRIMARY KEY (store_id, governorate)
);

CREATE TABLE store_counters (
  store_id     uuid PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
  order_number bigint NOT NULL DEFAULT 1000
);

CREATE TABLE orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id        uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  number          bigint NOT NULL,
  public_id       text NOT NULL UNIQUE,
  customer_id     uuid REFERENCES customers(id) ON DELETE SET NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN
                    ('pending','confirmed','preparing','ready','out_for_delivery','delivered','cancelled','rejected','returned')),
  payment_method  text NOT NULL DEFAULT 'cod',
  payment_status  text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid','refunded')),
  channel         text NOT NULL DEFAULT 'web' CHECK (channel IN ('web','staff')),
  currency        text NOT NULL,
  customer_name   text NOT NULL,
  phone           text NOT NULL,
  governorate     text NOT NULL,
  address         text NOT NULL,
  notes           text NOT NULL DEFAULT '',
  subtotal        bigint NOT NULL CHECK (subtotal >= 0),
  discount        bigint NOT NULL DEFAULT 0 CHECK (discount >= 0),
  delivery_fee    bigint NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total           bigint NOT NULL CHECK (total >= 0),
  promotion_id    uuid REFERENCES promotions(id) ON DELETE SET NULL,
  promo_code      text,
  delivery_cost   bigint NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
  extra_cost      bigint NOT NULL DEFAULT 0 CHECK (extra_cost >= 0),
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key text,
  version         integer NOT NULL DEFAULT 1,
  delivered_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, number),
  UNIQUE (store_id, idempotency_key)
);
CREATE INDEX orders_store_created ON orders (store_id, created_at DESC);
CREATE INDEX orders_store_status ON orders (store_id, status);
CREATE INDEX orders_store_delivered ON orders (store_id, delivered_at) WHERE status = 'delivered';
CREATE INDEX orders_customer ON orders (customer_id);

CREATE TABLE order_lines (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id      uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  order_id      uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id    uuid REFERENCES variants(id) ON DELETE SET NULL,
  product_id    uuid REFERENCES products(id) ON DELETE SET NULL,
  category_id   uuid,
  product_title text NOT NULL,
  variant_title text NOT NULL DEFAULT '',
  sku           text NOT NULL DEFAULT '',
  image         text,
  unit_price    bigint NOT NULL CHECK (unit_price >= 0),
  unit_cost     bigint NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  quantity      integer NOT NULL CHECK (quantity > 0),
  line_total    bigint NOT NULL CHECK (line_total >= 0)
);
CREATE INDEX order_lines_order ON order_lines (order_id);
CREATE INDEX order_lines_product ON order_lines (store_id, product_id);

CREATE TABLE order_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id    uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('created','status','edited','note')),
  from_status text,
  to_status   text,
  actor_id    uuid,
  actor_name  text NOT NULL DEFAULT '',
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order ON order_events (order_id, created_at);

CREATE TABLE inventory_movements (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  delta      integer NOT NULL,
  reason     text NOT NULL CHECK (reason IN ('initial','restock','correction','damage','return','sale','cancel')),
  order_id   uuid REFERENCES orders(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_variant ON inventory_movements (variant_id, created_at DESC);

CREATE TABLE expenses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name       text NOT NULL,
  category   text NOT NULL CHECK (category IN ('rent','salaries','utilities','marketing','supplies','delivery','other')),
  amount     bigint NOT NULL CHECK (amount > 0),
  spent_on   date NOT NULL,
  note       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_store_date ON expenses (store_id, spent_on);

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('new_order','low_stock','order_status')),
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  order_id   uuid REFERENCES orders(id) ON DELETE CASCADE,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_store ON notifications (store_id, created_at DESC);

CREATE TABLE storefront_layouts (
  store_id     uuid PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
  draft        jsonb NOT NULL DEFAULT '{"sections":[]}'::jsonb,
  version      integer NOT NULL DEFAULT 1,
  published    jsonb,
  published_at timestamptz
);

CREATE TABLE storefront_releases (
  store_id     uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  version      integer NOT NULL,
  layout       jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, version)
);

CREATE TABLE media (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id     uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  file_name    text NOT NULL,
  content_type text NOT NULL,
  bytes        integer NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  store_id   uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  actor_id   uuid,
  actor_name text NOT NULL DEFAULT '',
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text,
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_store ON audit_log (store_id, created_at DESC);

-- Row-level security: a second wall behind the explicit store_id filters in every query.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories','products','variants','customers','promotions','delivery_zones','store_counters',
    'orders','order_lines','order_events','inventory_movements','expenses','notifications','storefront_layouts',
    'storefront_releases','media','audit_log']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (store_id = NULLIF(current_setting('app.store_id', true), '')::uuid)
      WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
