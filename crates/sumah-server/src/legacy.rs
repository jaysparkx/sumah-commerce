//! `sumah import-legacy`: copies stores from the previous SUMAH Store (Next.js, one JSONB
//! document per store) into the normalised schema, then reconciles counts and totals.
//!
//! - Idempotent per store: a store id that already exists is skipped.
//! - Each store is imported in one transaction: it lands completely or not at all.
//! - Order ids from the old system become `public_id`, so old tracking links keep working.
//! - Old employee passwords (scrypt) cannot be carried over; identities come from SUMAH Core.

use crate::{db, provision, state::AppState};
use anyhow::{bail, Context};
use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use std::{collections::HashMap, path::PathBuf};
use sumah_domain::{iraq::GOVERNORATES, text::slugify, OrderStatus};
use uuid::Uuid;

pub struct Options {
    pub source_url: String,
    pub media_dir: Option<PathBuf>,
    pub dry_run: bool,
}

pub fn parse_args(args: &[String]) -> anyhow::Result<Options> {
    let mut source_url = std::env::var("LEGACY_DATABASE_URL").ok();
    let mut media_dir = std::env::var("LEGACY_MEDIA_DIR").ok().map(PathBuf::from);
    let mut dry_run = false;
    let mut iter = args.iter();
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--source" => source_url = iter.next().cloned(),
            "--media-dir" => media_dir = iter.next().map(PathBuf::from),
            "--dry-run" => dry_run = true,
            other => bail!("unknown option {other} (use --source URL --media-dir DIR --dry-run)"),
        }
    }
    Ok(Options {
        source_url: source_url.context("--source or LEGACY_DATABASE_URL is required")?,
        media_dir,
        dry_run,
    })
}

#[derive(sqlx::FromRow)]
struct LegacyStore {
    id: Uuid,
    organization_id: String,
    hostname: String,
    status: String,
    data: Value,
}

#[derive(Default, Debug)]
pub struct Report {
    pub store: String,
    pub old_orders: usize,
    pub new_orders: i64,
    pub old_total: i64,
    pub new_total: i64,
    pub products: usize,
    pub variants: usize,
    pub customers: i64,
    pub expenses: usize,
    pub promotions: usize,
    pub media: usize,
    pub warnings: Vec<String>,
}

impl Report {
    fn ok(&self) -> bool {
        self.old_orders as i64 == self.new_orders && self.old_total == self.new_total
    }
}

fn s(v: &Value) -> String {
    match v {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

/// Money in the old documents is a JSON number (IQD); round to whole units.
fn money(v: &Value) -> i64 {
    v.as_f64()
        .or_else(|| s(v).replace(',', "").parse().ok())
        .map(|f| f.round().max(0.0) as i64)
        .unwrap_or(0)
}

fn ts(v: &Value) -> Option<DateTime<Utc>> {
    v.as_str()
        .and_then(|t| DateTime::parse_from_rfc3339(t).ok())
        .map(|t| t.with_timezone(&Utc))
}

fn hex(v: &Value) -> Option<String> {
    let c = s(v);
    (c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())).then_some(c)
}

pub fn map_status(old: &str) -> OrderStatus {
    match old {
        "approved" | "confirmed" => OrderStatus::Confirmed,
        "preparing" | "processing" => OrderStatus::Preparing,
        "ready" => OrderStatus::Ready,
        "out-for-delivery" | "shipping" | "shipped" => OrderStatus::OutForDelivery,
        "delivered" | "completed" => OrderStatus::Delivered,
        "rejected" => OrderStatus::Rejected,
        "returned" => OrderStatus::Returned,
        "cancelled" => OrderStatus::Cancelled,
        _ => OrderStatus::Pending, // pending, edit-requested, unknown
    }
}

pub fn governorate_from(address: &str) -> String {
    GOVERNORATES
        .iter()
        .find(|g| address.contains(*g))
        .map(|g| g.to_string())
        .unwrap_or_else(|| "غير محدد".to_string())
}

fn expense_category(old: &str) -> &'static str {
    match old {
        "rent" | "إيجار" => "rent",
        "salaries" | "رواتب" => "salaries",
        "utilities" | "خدمات" | "كهرباء" => "utilities",
        "marketing" | "تسويق" | "إعلانات" => "marketing",
        "supplies" | "مواد" | "مستلزمات" => "supplies",
        "delivery" | "توصيل" => "delivery",
        _ => "other",
    }
}

pub async fn run(state: &AppState, options: Options) -> anyhow::Result<Vec<Report>> {
    let source = PgPoolOptions::new()
        .max_connections(2)
        .connect(&options.source_url)
        .await
        .context("connect to legacy database")?;
    let stores: Vec<LegacyStore> = sqlx::query_as("SELECT id, organization_id, hostname, status, data FROM stores ORDER BY hostname")
        .fetch_all(&source)
        .await
        .context("read legacy stores (connect as the table owner so row-level security does not hide rows)")?;
    println!("legacy stores found: {}", stores.len());
    let mut reports = Vec::new();
    for legacy in stores {
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM stores WHERE id = $1 OR hostname = $2)")
            .bind(legacy.id)
            .bind(target_hostname(state, &legacy.hostname))
            .fetch_one(&state.pool)
            .await?;
        if exists {
            println!("{}: already imported, skipped", legacy.hostname);
            continue;
        }
        let report = import_store(state, &legacy, &options)
            .await
            .with_context(|| format!("import {}", legacy.hostname))?;
        print_report(&report);
        reports.push(report);
    }
    Ok(reports)
}

/// Old hostnames are `<slug>.localhost` locally and `<slug>.sumahtrust.com` in production;
/// the slug is kept and the new store domain applied.
fn target_hostname(state: &AppState, old: &str) -> String {
    state.config.store_hostname(old.split('.').next().unwrap_or(old))
}

fn print_report(r: &Report) {
    println!(
        "{}: orders {}/{} · totals {}/{} · products {} ({} variants) · customers {} · expenses {} · promotions {} · media {} → {}",
        r.store,
        r.new_orders,
        r.old_orders,
        r.new_total,
        r.old_total,
        r.products,
        r.variants,
        r.customers,
        r.expenses,
        r.promotions,
        r.media,
        if r.ok() { "OK" } else { "MISMATCH" }
    );
    for warning in &r.warnings {
        println!("  ! {warning}");
    }
}

async fn import_store(state: &AppState, legacy: &LegacyStore, options: &Options) -> anyhow::Result<Report> {
    let data = &legacy.data;
    let settings = &data["settings"];
    let slug = legacy.hostname.split('.').next().unwrap_or_default().to_string();
    let hostname = target_hostname(state, &legacy.hostname);
    let name = Some(s(&settings["store_name"]))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| slug.clone());
    let org = Uuid::parse_str(&legacy.organization_id).ok();
    let mut report = Report {
        store: hostname.clone(),
        ..Default::default()
    };

    // Media: copy `<legacy>/<store-id>/<file>` and remember the new URL for every old one.
    let mut media_urls: HashMap<String, String> = HashMap::new();
    let mut media_rows: Vec<(Uuid, String, String, i32)> = Vec::new();
    if let Some(dir) = &options.media_dir {
        let source_dir = dir.join(legacy.id.to_string());
        if let Ok(mut entries) = tokio::fs::read_dir(&source_dir).await {
            let target_dir = state.config.media_dir.join(legacy.id.to_string());
            while let Some(entry) = entries.next_entry().await? {
                let file = entry.file_name().to_string_lossy().to_string();
                let Some(ext) = file
                    .rsplit_once('.')
                    .map(|(_, e)| e.to_lowercase())
                    .filter(|e| ["png", "jpg", "jpeg", "webp"].contains(&e.as_str()))
                else {
                    continue;
                };
                let ext = if ext == "jpeg" { "jpg".to_string() } else { ext };
                let id = Uuid::new_v4();
                let new_name = format!("{id}.{ext}");
                let bytes = tokio::fs::read(entry.path()).await?;
                if !options.dry_run {
                    tokio::fs::create_dir_all(&target_dir).await?;
                    tokio::fs::write(target_dir.join(&new_name), &bytes).await?;
                }
                let content_type = match ext.as_str() {
                    "png" => "image/png",
                    "webp" => "image/webp",
                    _ => "image/jpeg",
                };
                media_urls.insert(format!("/api/media/{file}"), format!("/media/{new_name}"));
                media_rows.push((id, new_name, content_type.to_string(), bytes.len() as i32));
            }
        }
    }
    report.media = media_rows.len();
    let image = |url: &str| -> Option<String> {
        if let Some(mapped) = media_urls.get(url) {
            return Some(mapped.clone());
        }
        if url.starts_with("/api/media/") {
            return None; // not found in the media folder; dropped and reported
        }
        if let Some(file) = url.strip_prefix("/images/").and_then(|rest| rest.rsplit('/').next()) {
            // Images bundled with the old app: reuse the copy shipped in /static/demo if present.
            return state
                .config
                .static_dir
                .join("demo")
                .join(file)
                .exists()
                .then(|| format!("/static/demo/{file}"));
        }
        url.starts_with("https://").then(|| url.to_string())
    };

    provision::create_store(state, legacy.id, org, &slug, &hostname, &name, "IQD", org.is_some(), "essential")
        .await
        .map_err(|e| anyhow::anyhow!("create store: {e}"))?;
    let mut tx = db::tenant_tx(&state.pool, legacy.id).await?;

    // Settings, mapped onto the new shape.
    let mut new_settings = provision::default_settings(&name, "essential");
    new_settings["tagline"] = json!(s(&settings["store_subtitle"]));
    new_settings["description"] = json!(s(&settings["footer_text"]));
    for (from, to) in [
        ("brand_primary_color", "primary"),
        ("brand_accent_color", "accent"),
        ("brand_background_color", "background"),
        ("brand_foreground_color", "foreground"),
    ] {
        if let Some(color) = hex(&settings[from]) {
            new_settings["theme"][to] = json!(color);
        }
    }
    new_settings["announcement"] =
        json!({ "enabled": settings["announcement_enabled"] == true, "text": s(&settings["announcement_text"]) });
    new_settings["acceptingOrders"] = json!(settings["accepting_orders"] != false && settings["accepting_website_orders"] != false);
    if let Some(cap) = settings["max_daily_orders"].as_i64().filter(|c| *c > 0) {
        new_settings["dailyOrderCap"] = json!(cap);
    }
    let logo = ["logo_light_url", "logo_url"]
        .iter()
        .map(|k| s(&settings[*k]))
        .find(|u| !u.is_empty());
    new_settings["logoUrl"] = logo
        .and_then(|u| media_urls.get(&u).cloned())
        .map(Value::from)
        .unwrap_or(Value::Null);
    let status = match legacy.status.as_str() {
        "suspended" => "suspended",
        "setup" if org.is_some() => "setup",
        _ => "active",
    };
    sqlx::query("UPDATE stores SET settings = $1, status = $2 WHERE id = $3")
        .bind(&new_settings)
        .bind(status)
        .bind(legacy.id)
        .execute(&mut *tx)
        .await?;
    for (id, file, content_type, bytes) in &media_rows {
        sqlx::query("INSERT INTO media (id, store_id, file_name, content_type, bytes) VALUES ($1,$2,$3,$4,$5)")
            .bind(id)
            .bind(legacy.id)
            .bind(file)
            .bind(content_type)
            .bind(bytes)
            .execute(&mut *tx)
            .await?;
    }

    // Categories (old products reference them by name).
    let mut categories: HashMap<String, Uuid> = HashMap::new();
    for (position, cat) in data["categories"].as_array().cloned().unwrap_or_default().iter().enumerate() {
        let cname = s(&cat["name"]);
        if cname.is_empty() || categories.contains_key(&cname) {
            continue;
        }
        let mut cslug = slugify(&cname);
        if categories.values().count() > 0 {
            let taken: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM categories WHERE store_id = $1 AND slug = $2)")
                .bind(legacy.id)
                .bind(&cslug)
                .fetch_one(&mut *tx)
                .await?;
            if taken {
                cslug = format!("{cslug}-{position}");
            }
        }
        let id: Uuid =
            sqlx::query_scalar("INSERT INTO categories (store_id, name, slug, position, hidden) VALUES ($1,$2,$3,$4,$5) RETURNING id")
                .bind(legacy.id)
                .bind(&cname)
                .bind(cslug)
                .bind(cat["order"].as_i64().unwrap_or(position as i64) as i32)
                .bind(cat["hidden"] == true)
                .fetch_one(&mut *tx)
                .await?;
        categories.insert(cname, id);
    }

    // Inventory items (old "ingredients") keyed by id.
    let inventory: HashMap<String, (String, i64)> = data["inventory"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .iter()
        .map(|i| {
            (
                s(&i["id"]),
                (s(&i["name"]), i["current_qty"].as_f64().unwrap_or(0.0).floor().max(0.0) as i64),
            )
        })
        .collect();

    // Products → products + variants (one variant per combination of option choices).
    let mut variant_by_key: HashMap<(String, Vec<String>), Uuid> = HashMap::new();
    let mut product_ids: HashMap<String, Uuid> = HashMap::new();
    let mut product_cost: HashMap<String, i64> = HashMap::new();
    let mut used_slugs: Vec<String> = Vec::new();
    for product in data["products"].as_array().cloned().unwrap_or_default() {
        let old_id = s(&product["id"]);
        let title = s(&product["name"]);
        if old_id.is_empty() || title.is_empty() {
            report.warnings.push("product without id or name skipped".into());
            continue;
        }
        let mut pslug = slugify(&title);
        while used_slugs.contains(&pslug) {
            pslug = format!("{pslug}-{}", used_slugs.len());
        }
        used_slugs.push(pslug.clone());
        let mut images: Vec<String> = Vec::new();
        for url in product["images"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(s)
            .chain(std::iter::once(s(&product["image"])))
        {
            if url.is_empty() || images.contains(&url) {
                continue;
            }
            match image(&url) {
                Some(mapped) if !images.contains(&mapped) => images.push(mapped),
                Some(_) => {}
                None => report.warnings.push(format!("{title}: image {url} not found in media folder")),
            }
        }
        let groups: Vec<(String, Vec<(String, String, i64)>)> = product["options"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|o| {
                let choices: Vec<(String, String, i64)> = o["choices"]
                    .as_array()?
                    .iter()
                    .map(|c| (s(&c["id"]), s(&c["name"]), money(&c["priceAdjustment"])))
                    .collect();
                (!choices.is_empty()).then(|| (s(&o["label"]), choices))
            })
            .take(3)
            .collect();
        let options: Vec<Value> = groups
            .iter()
            .map(|(label, choices)| json!({ "name": label, "values": choices.iter().map(|c| &c.1).collect::<Vec<_>>() }))
            .collect();
        let category_id = categories.get(&s(&product["category"])).copied();
        let status = "active";
        // Old `discountedPrice` is the selling price; `basePrice` becomes the struck-through price.
        let list_price = money(&product["basePrice"]);
        let (base_price, compare) = match product["discountedPrice"].as_f64() {
            Some(sale) => (sale.round().max(0.0) as i64, Some(list_price)),
            None => (list_price, None),
        };
        let cost = money(&product["cost"]);
        let new_id: Uuid = sqlx::query_scalar(
            "INSERT INTO products (store_id, category_id, title, slug, description, status, images, options) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        )
        .bind(legacy.id)
        .bind(category_id)
        .bind(&title)
        .bind(&pslug)
        .bind(s(&product["description"]))
        .bind(status)
        .bind(json!(images))
        .bind(json!(options))
        .fetch_one(&mut *tx)
        .await?;
        product_ids.insert(old_id.clone(), new_id);
        product_cost.insert(old_id.clone(), cost);
        report.products += 1;

        // Stock: a product whose single ingredient is consumed 1:1 maps to that item's quantity.
        let ingredients = product["ingredients"].as_array().cloned().unwrap_or_default();
        let shared_stock = match ingredients.as_slice() {
            [one] if one["quantity"].as_f64() == Some(1.0) => inventory.get(&s(&one["inventoryItemId"])).map(|(_, qty)| *qty),
            [] => None,
            _ => {
                report.warnings.push(format!(
                    "{title}: recipe-based stock (several ingredients) imported as 0, adjust manually"
                ));
                None
            }
        };
        // Cartesian product of option choices.
        let mut combos: Vec<Vec<(String, String, i64)>> = vec![vec![]];
        for (_, choices) in &groups {
            combos = combos
                .iter()
                .flat_map(|prefix| choices.iter().map(move |c| [prefix.clone(), vec![c.clone()]].concat()))
                .collect();
        }
        if combos.len() > 100 {
            combos.truncate(100);
            report
                .warnings
                .push(format!("{title}: more than 100 variants, extra combinations dropped"));
        }
        if combos.len() > 1 && shared_stock.is_some() {
            report.warnings.push(format!(
                "{title}: one shared stock count ({}) placed on the first variant",
                shared_stock.unwrap_or(0)
            ));
        }
        for (position, combo) in combos.iter().enumerate() {
            let price = base_price + combo.iter().map(|c| c.2).sum::<i64>();
            let values: Vec<String> = combo.iter().map(|c| c.1.clone()).collect();
            let available = if position == 0 {
                shared_stock.unwrap_or(0).min(i32::MAX as i64) as i32
            } else {
                0
            };
            let variant_id: Uuid = sqlx::query_scalar(
                "INSERT INTO variants (store_id, product_id, title, option_values, price, compare_at_price, cost, available, position)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
            )
            .bind(legacy.id)
            .bind(new_id)
            .bind(values.join(" / "))
            .bind(json!(values))
            .bind(price.max(0))
            .bind(compare.filter(|c| *c > price))
            .bind(cost)
            .bind(available)
            .bind(position as i32)
            .fetch_one(&mut *tx)
            .await?;
            if available > 0 {
                sqlx::query("INSERT INTO inventory_movements (store_id, variant_id, delta, reason, actor_name) VALUES ($1,$2,$3,'initial','import')")
                    .bind(legacy.id)
                    .bind(variant_id)
                    .bind(available)
                    .execute(&mut *tx)
                    .await?;
            }
            let mut key: Vec<String> = combo.iter().map(|c| c.0.clone()).collect();
            key.sort();
            variant_by_key.insert((old_id.clone(), key), variant_id);
            report.variants += 1;
        }
    }

    // Promotions: codes and automatic discounts.
    for promo in data["records"]["promocodes"].as_array().cloned().unwrap_or_default() {
        let code = s(&promo["code"]).to_uppercase();
        if code.is_empty() {
            continue;
        }
        let target = product_ids.get(&s(&promo["productId"])).copied();
        sqlx::query(
            "INSERT INTO promotions (store_id, name, code, kind, value, scope, target_id, usage_limit, usage_count, active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING",
        )
        .bind(legacy.id)
        .bind(&code)
        .bind(&code)
        .bind(if promo["discountType"] == "percentage" {
            "percent"
        } else {
            "fixed"
        })
        .bind(money(&promo["discountValue"]).max(1))
        .bind(if target.is_some() { "product" } else { "all" })
        .bind(target)
        .bind(promo["maxUsage"].as_i64().map(|n| n as i32))
        .bind(promo["usageCount"].as_i64().unwrap_or(0) as i32)
        .bind(promo["active"] != false)
        .execute(&mut *tx)
        .await?;
        report.promotions += 1;
    }
    for discount in data["records"]["discounts"].as_array().cloned().unwrap_or_default() {
        let (scope, target) = match s(&discount["appliesTo"]).as_str() {
            "product" => ("product", product_ids.get(&s(&discount["productId"])).copied()),
            "category" => ("category", categories.get(&s(&discount["categoryName"])).copied()),
            _ => ("all", None),
        };
        if scope != "all" && target.is_none() {
            report
                .warnings
                .push(format!("discount {}: target not found, skipped", s(&discount["name"])));
            continue;
        }
        let date = |v: &Value| {
            s(v).parse::<chrono::NaiveDate>()
                .ok()
                .and_then(|d| d.and_hms_opt(0, 0, 0))
                .map(|d| d.and_utc())
        };
        sqlx::query(
            "INSERT INTO promotions (store_id, name, kind, value, scope, target_id, starts_at, ends_at, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        )
        .bind(legacy.id)
        .bind(s(&discount["name"]))
        .bind(if discount["discountType"] == "percentage" { "percent" } else { "fixed" })
        .bind(money(&discount["discountValue"]).max(1))
        .bind(scope)
        .bind(target)
        .bind(date(&discount["startDate"]))
        .bind(date(&discount["endDate"]).map(|d| d + chrono::Duration::hours(24) - chrono::Duration::seconds(1)))
        .bind(discount["active"] != false)
        .execute(&mut *tx)
        .await?;
        report.promotions += 1;
    }

    // Orders, oldest first so order numbers follow creation time.
    let mut orders = data["orders"].as_array().cloned().unwrap_or_default();
    orders.sort_by_key(|o| s(&o["created_at"]));
    report.old_orders = orders.len();
    for order in &orders {
        report.old_total += money(&order["total_price"]);
        let created = ts(&order["created_at"]).unwrap_or_else(Utc::now);
        let updated = ts(&order["updated_at"]).unwrap_or(created);
        let status = map_status(&s(&order["status"]));
        let phone = sumah_domain::iraq::normalize_mobile(&s(&order["phone"])).unwrap_or_else(|| s(&order["phone"]));
        let customer_name = Some(s(&order["customer_name"]))
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| "زبون".into());
        let address = s(&order["address"]);
        let customer_id: Uuid = sqlx::query_scalar(
            "INSERT INTO customers (store_id, name, phone, created_at) VALUES ($1,$2,$3,$4)
             ON CONFLICT (store_id, phone) DO UPDATE SET name = customers.name RETURNING id",
        )
        .bind(legacy.id)
        .bind(&customer_name)
        .bind(&phone)
        .bind(created)
        .fetch_one(&mut *tx)
        .await?;
        let lines = order["items"].as_array().cloned().unwrap_or_default();
        let subtotal: i64 = lines
            .iter()
            .map(|l| money(&l["price"]) * l["quantity"].as_i64().unwrap_or(1).max(1))
            .sum();
        let total = money(&order["total_price"]);
        let number: i64 =
            sqlx::query_scalar("UPDATE store_counters SET order_number = order_number + 1 WHERE store_id = $1 RETURNING order_number")
                .bind(legacy.id)
                .fetch_one(&mut *tx)
                .await?;
        let order_id: Uuid = sqlx::query_scalar(
            "INSERT INTO orders (store_id, number, public_id, customer_id, status, payment_status, channel, currency, customer_name, phone, governorate,
                                 address, notes, subtotal, discount, delivery_fee, total, promo_code, delivery_cost, extra_cost, created_at, updated_at, delivered_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'IQD',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id",
        )
        .bind(legacy.id)
        .bind(number)
        .bind(s(&order["id"]))
        .bind(customer_id)
        .bind(status.as_str())
        .bind(if status == OrderStatus::Delivered { "paid" } else { "unpaid" })
        .bind(if s(&order["created_by"]) == "sales" { "staff" } else { "web" })
        .bind(&customer_name)
        .bind(&phone)
        .bind(governorate_from(&address))
        .bind(if address.is_empty() { "—".to_string() } else { address.clone() })
        .bind(s(&order["notes"]))
        .bind(subtotal)
        .bind((subtotal - total).max(0))
        .bind((total - subtotal).max(0))
        .bind(total)
        .bind(Some(s(&order["promo_code"])).filter(|c| !c.is_empty()))
        .bind(money(&order["deliveryCost"]))
        .bind(money(&order["extraCosts"]))
        .bind(created)
        .bind(updated)
        .bind((status == OrderStatus::Delivered).then_some(updated))
        .fetch_one(&mut *tx)
        .await?;
        for line in &lines {
            let old_product = s(&line["productId"]);
            let mut key: Vec<String> = line["selectedOptions"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(s)
                .collect();
            key.sort();
            let variant = variant_by_key.get(&(old_product.clone(), key)).copied();
            let quantity = line["quantity"].as_i64().unwrap_or(1).max(1);
            let price = money(&line["price"]);
            sqlx::query(
                "INSERT INTO order_lines (store_id, order_id, variant_id, product_id, category_id, product_title, variant_title, unit_price, unit_cost, quantity, line_total)
                 VALUES ($1,$2,$3,$4,(SELECT category_id FROM products WHERE id = $4),$5,$6,$7,$8,$9,$10)",
            )
            .bind(legacy.id)
            .bind(order_id)
            .bind(variant)
            .bind(product_ids.get(&old_product).copied())
            .bind(Some(s(&line["productName"])).filter(|n| !n.is_empty()).unwrap_or_else(|| "منتج".into()))
            .bind(s(&line["optionName"]))
            .bind(price)
            .bind(product_cost.get(&old_product).copied().unwrap_or(0))
            .bind(quantity as i32)
            .bind(price * quantity)
            .execute(&mut *tx)
            .await?;
        }
        sqlx::query("INSERT INTO order_events (store_id, order_id, kind, to_status, actor_name, note, created_at) VALUES ($1,$2,'created','pending','import',$3,$4)")
            .bind(legacy.id)
            .bind(order_id)
            .bind("نُقل من النظام السابق")
            .bind(created)
            .execute(&mut *tx)
            .await?;
        if status != OrderStatus::Pending {
            sqlx::query("INSERT INTO order_events (store_id, order_id, kind, from_status, to_status, actor_name, created_at) VALUES ($1,$2,'status','pending',$3,'import',$4)")
                .bind(legacy.id)
                .bind(order_id)
                .bind(status.as_str())
                .bind(updated)
                .execute(&mut *tx)
                .await?;
        }
    }

    // Expenses (shop expenses only; the old "personal" ledger is not business data).
    for expense in data["expenses"].as_array().cloned().unwrap_or_default() {
        let amount = money(&expense["amount"]);
        if amount <= 0 {
            continue;
        }
        let spent_on = ts(&expense["created_at"])
            .map(|t| t.date_naive())
            .unwrap_or_else(|| Utc::now().date_naive());
        sqlx::query("INSERT INTO expenses (store_id, name, category, amount, spent_on, note) VALUES ($1,$2,$3,$4,$5,$6)")
            .bind(legacy.id)
            .bind(
                Some(s(&expense["name"]))
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| "مصروف".into()),
            )
            .bind(expense_category(&s(&expense["category"])))
            .bind(amount)
            .bind(spent_on)
            .bind(
                format!("{} · {}", s(&expense["expense_type"]), s(&expense["frequency"]))
                    .trim_matches([' ', '·'])
                    .to_string(),
            )
            .execute(&mut *tx)
            .await?;
        report.expenses += 1;
    }
    if !data["records"]["employees"].as_array().map(Vec::is_empty).unwrap_or(true) {
        report
            .warnings
            .push("local sales employees were not imported (their passwords cannot be converted); add them again from Team".into());
    }

    // Reconcile inside the transaction before committing.
    let (count, sum): (i64, i64) = sqlx::query_as("SELECT count(*), coalesce(sum(total),0)::bigint FROM orders WHERE store_id = $1")
        .bind(legacy.id)
        .fetch_one(&mut *tx)
        .await?;
    report.new_orders = count;
    report.new_total = sum;
    report.customers = sqlx::query_scalar("SELECT count(*) FROM customers WHERE store_id = $1")
        .bind(legacy.id)
        .fetch_one(&mut *tx)
        .await?;
    if !report.ok() {
        tx.rollback().await?;
        sqlx::query("DELETE FROM stores WHERE id = $1")
            .bind(legacy.id)
            .execute(&state.pool)
            .await?;
        bail!("reconciliation failed for {}: {:?}", report.store, report);
    }
    if options.dry_run {
        tx.rollback().await?;
        sqlx::query("DELETE FROM stores WHERE id = $1")
            .bind(legacy.id)
            .execute(&state.pool)
            .await?;
        report.warnings.push("dry run: nothing was kept".into());
    } else {
        tx.commit().await?;
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statuses_and_governorates() {
        assert_eq!(map_status("approved"), OrderStatus::Confirmed);
        assert_eq!(map_status("out-for-delivery"), OrderStatus::OutForDelivery);
        assert_eq!(map_status("completed"), OrderStatus::Delivered);
        assert_eq!(map_status("edit-requested"), OrderStatus::Pending);
        assert_eq!(governorate_from("البصرة - العشار"), "البصرة");
        assert_eq!(governorate_from("قرب المول"), "غير محدد");
        assert_eq!(money(&json!(1999.6)), 2000);
        assert_eq!(money(&json!("25,000")), 25000);
    }
}
