//! Order placement and lifecycle. Every mutation runs in one tenant transaction and
//! writes an order event, inventory movements and a notification alongside it.

use super::pricing::{self, LineInput};
use crate::{
    db::{self, Tx},
    error::{AppError, AppResult},
    state::AppState,
    tenancy::Store,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{DateTime, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sumah_domain::{iraq, OrderStatus};
use uuid::Uuid;

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PlaceOrder {
    pub customer_name: String,
    pub phone: String,
    pub governorate: String,
    pub address: String,
    #[serde(default)]
    pub notes: String,
    pub lines: Vec<LineInput>,
    #[serde(default)]
    pub promo_code: Option<String>,
    #[serde(default)]
    pub delivery_fee: Option<i64>,
    pub idempotency_key: Uuid,
}

pub struct Actor {
    pub user_id: Option<Uuid>,
    pub name: String,
}

#[derive(Clone, Copy)]
pub enum Channel {
    Web,
    Staff,
}

fn public_id() -> String {
    let mut bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn validate(input: &PlaceOrder) -> AppResult<(String, String, String, String)> {
    let name = input.customer_name.trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err(AppError::invalid("customerName", "اكتب اسم الزبون."));
    }
    let phone = iraq::normalize_mobile(&input.phone).ok_or_else(|| AppError::invalid("phone", "رقم الهاتف غير صحيح. مثال: 07701234567"))?;
    if !iraq::is_governorate(input.governorate.trim()) {
        return Err(AppError::invalid("governorate", "اختر المحافظة."));
    }
    let address = input.address.trim();
    if address.chars().count() < 3 || address.chars().count() > 400 {
        return Err(AppError::invalid("address", "اكتب العنوان بالتفصيل."));
    }
    if input.notes.chars().count() > 1000 {
        return Err(AppError::invalid("notes", "الملاحظات طويلة جداً."));
    }
    Ok((name.to_string(), phone, input.governorate.trim().to_string(), address.to_string()))
}

/// Places an order: reprices on the server, reserves stock with row locks, and is
/// idempotent per `idempotency_key`. Returns the order id.
pub async fn place(state: &AppState, store: &Store, input: PlaceOrder, channel: Channel, actor: Option<Actor>) -> AppResult<Uuid> {
    let (name, phone, governorate, address) = validate(&input)?;
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;

    if let Some(existing) = sqlx::query_scalar::<_, Uuid>("SELECT id FROM orders WHERE store_id = $1 AND idempotency_key = $2")
        .bind(store.id)
        .bind(input.idempotency_key.to_string())
        .fetch_optional(&mut *tx)
        .await?
    {
        return Ok(existing);
    }
    if matches!(channel, Channel::Web) {
        if !store.accepting_orders() {
            return Err(AppError::rule("المتجر لا يستقبل طلبات حالياً."));
        }
        if let Some(cap) = store.settings["dailyOrderCap"].as_i64() {
            let today: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM orders WHERE store_id = $1 AND channel = 'web'
                   AND (created_at AT TIME ZONE 'Asia/Baghdad')::date = (now() AT TIME ZONE 'Asia/Baghdad')::date",
            )
            .bind(store.id)
            .fetch_one(&mut *tx)
            .await?;
            if today >= cap {
                return Err(AppError::rule("اكتمل عدد الطلبات المسموح اليوم. حاول غداً."));
            }
        }
    } else if !store.commerce_allowed {
        return Err(AppError::rule("إنشاء الطلبات متوقف وفق الاشتراك الحالي."));
    }

    let delivery_override = if matches!(channel, Channel::Staff) {
        input.delivery_fee
    } else {
        None
    };
    let quote = pricing::quote(
        &mut tx,
        store,
        &input.lines,
        input.promo_code.as_deref(),
        Some(&governorate),
        delivery_override,
        true,
    )
    .await?;
    if !quote.all_available() {
        let missing = quote
            .lines
            .iter()
            .find(|l| !l.ok)
            .map(|l| l.product_title.clone())
            .unwrap_or_default();
        return Err(AppError::conflict(format!("الكمية المطلوبة غير متوفرة: {missing}")));
    }

    let customer_id: Uuid = sqlx::query_scalar(
        "INSERT INTO customers (store_id, name, phone) VALUES ($1,$2,$3)
         ON CONFLICT (store_id, phone) DO UPDATE SET name = customers.name RETURNING id",
    )
    .bind(store.id)
    .bind(&name)
    .bind(&phone)
    .fetch_one(&mut *tx)
    .await?;
    let number: i64 =
        sqlx::query_scalar("UPDATE store_counters SET order_number = order_number + 1 WHERE store_id = $1 RETURNING order_number")
            .bind(store.id)
            .fetch_one(&mut *tx)
            .await?;
    let promo_code = quote.promotion_id.and(input.promo_code.as_deref().map(|c| c.trim().to_uppercase()));
    let order_id: Uuid = sqlx::query_scalar(
        "INSERT INTO orders (store_id, number, public_id, customer_id, channel, currency, customer_name, phone, governorate, address, notes,
                             subtotal, discount, delivery_fee, total, promotion_id, promo_code, created_by, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id",
    )
    .bind(store.id)
    .bind(number)
    .bind(public_id())
    .bind(customer_id)
    .bind(if matches!(channel, Channel::Web) { "web" } else { "staff" })
    .bind(quote.currency)
    .bind(&name)
    .bind(&phone)
    .bind(&governorate)
    .bind(&address)
    .bind(input.notes.trim())
    .bind(quote.subtotal)
    .bind(quote.discount)
    .bind(quote.delivery_fee)
    .bind(quote.total)
    .bind(quote.promotion_id)
    .bind(promo_code)
    .bind(actor.as_ref().and_then(|a| a.user_id))
    .bind(input.idempotency_key.to_string())
    .fetch_one(&mut *tx)
    .await?;

    let actor_name = actor.as_ref().map(|a| a.name.clone()).unwrap_or_else(|| "الزبون".to_string());
    for line in &quote.lines {
        sqlx::query(
            "INSERT INTO order_lines (store_id, order_id, variant_id, product_id, category_id, product_title, variant_title, sku, image, unit_price, unit_cost, quantity, line_total)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
        )
        .bind(store.id)
        .bind(order_id)
        .bind(line.variant_id)
        .bind(line.product_id)
        .bind(line.category_id)
        .bind(&line.product_title)
        .bind(&line.variant_title)
        .bind(&line.sku)
        .bind(&line.image)
        .bind(line.unit_price)
        .bind(line.unit_cost)
        .bind(line.quantity as i32)
        .bind(line.line_total)
        .execute(&mut *tx)
        .await?;
        sqlx::query("UPDATE variants SET available = available - $1 WHERE id = $2 AND store_id = $3")
            .bind(line.quantity as i32)
            .bind(line.variant_id)
            .bind(store.id)
            .execute(&mut *tx)
            .await?;
        sqlx::query(
            "INSERT INTO inventory_movements (store_id, variant_id, delta, reason, order_id, actor_name) VALUES ($1,$2,$3,'sale',$4,$5)",
        )
        .bind(store.id)
        .bind(line.variant_id)
        .bind(-(line.quantity as i32))
        .bind(order_id)
        .bind(&actor_name)
        .execute(&mut *tx)
        .await?;
    }
    if let Some(promotion_id) = quote.promotion_id {
        sqlx::query("UPDATE promotions SET usage_count = usage_count + 1 WHERE id = $1 AND store_id = $2")
            .bind(promotion_id)
            .bind(store.id)
            .execute(&mut *tx)
            .await?;
    }
    event(
        &mut tx,
        store.id,
        order_id,
        "created",
        None,
        Some(OrderStatus::Pending),
        actor.as_ref().and_then(|a| a.user_id),
        &actor_name,
        "",
    )
    .await?;
    notify(
        &mut tx,
        store.id,
        "new_order",
        &format!("طلب جديد #{number}"),
        &format!("{name} — {}", sumah_domain::money::format_minor(quote.total, store.currency)),
        Some(order_id),
    )
    .await?;
    low_stock_alerts(&mut tx, store.id, &quote.lines.iter().map(|l| l.variant_id).collect::<Vec<_>>()).await?;
    tx.commit().await?;
    Ok(order_id)
}

#[allow(clippy::too_many_arguments)]
pub async fn event(
    tx: &mut Tx,
    store_id: Uuid,
    order_id: Uuid,
    kind: &str,
    from: Option<OrderStatus>,
    to: Option<OrderStatus>,
    actor_id: Option<Uuid>,
    actor_name: &str,
    note: &str,
) -> AppResult<()> {
    sqlx::query("INSERT INTO order_events (store_id, order_id, kind, from_status, to_status, actor_id, actor_name, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)")
        .bind(store_id)
        .bind(order_id)
        .bind(kind)
        .bind(from.map(OrderStatus::as_str))
        .bind(to.map(OrderStatus::as_str))
        .bind(actor_id)
        .bind(actor_name)
        .bind(note)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub async fn notify(tx: &mut Tx, store_id: Uuid, kind: &str, title: &str, body: &str, order_id: Option<Uuid>) -> AppResult<()> {
    sqlx::query("INSERT INTO notifications (store_id, kind, title, body, order_id) VALUES ($1,$2,$3,$4,$5)")
        .bind(store_id)
        .bind(kind)
        .bind(title)
        .bind(body)
        .bind(order_id)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub async fn low_stock_alerts(tx: &mut Tx, store_id: Uuid, variant_ids: &[Uuid]) -> AppResult<()> {
    let low: Vec<(String, String, i32)> = sqlx::query_as(
        "SELECT p.title, v.title, v.available FROM variants v JOIN products p ON p.id = v.product_id
          WHERE v.store_id = $1 AND v.id = ANY($2) AND v.available <= v.low_stock_threshold",
    )
    .bind(store_id)
    .bind(variant_ids)
    .fetch_all(&mut **tx)
    .await?;
    for (product, variant, available) in low {
        let label = if variant.is_empty() {
            product
        } else {
            format!("{product} — {variant}")
        };
        notify(
            tx,
            store_id,
            "low_stock",
            "مخزون منخفض",
            &format!("{label}: المتبقي {available}"),
            None,
        )
        .await?;
    }
    Ok(())
}

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct OrderSummary {
    pub id: Uuid,
    pub number: i64,
    pub status: String,
    pub payment_status: String,
    pub customer_name: String,
    pub phone: String,
    pub governorate: String,
    pub total: i64,
    pub currency: String,
    pub item_count: i64,
    pub channel: String,
    pub created_at: DateTime<Utc>,
}

pub const SUMMARY_COLUMNS: &str =
    "o.id, o.number, o.status, o.payment_status, o.customer_name, o.phone, o.governorate, o.total, o.currency,
    (SELECT coalesce(sum(quantity),0)::bigint FROM order_lines l WHERE l.order_id = o.id) AS item_count, o.channel, o.created_at";

#[derive(sqlx::FromRow)]
struct OrderRow {
    id: Uuid,
    number: i64,
    public_id: String,
    status: String,
    payment_status: String,
    channel: String,
    currency: String,
    customer_name: String,
    phone: String,
    governorate: String,
    address: String,
    notes: String,
    subtotal: i64,
    discount: i64,
    delivery_fee: i64,
    total: i64,
    promo_code: Option<String>,
    delivery_cost: i64,
    extra_cost: i64,
    version: i32,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

pub async fn load(state: &AppState, tx: &mut Tx, store: &Store, id: Uuid) -> AppResult<Value> {
    let order: OrderRow = sqlx::query_as(
        "SELECT id, number, public_id, status, payment_status, channel, currency, customer_name, phone, governorate, address, notes,
                subtotal, discount, delivery_fee, total, promo_code, delivery_cost, extra_cost, version, created_at, updated_at
           FROM orders WHERE id = $1 AND store_id = $2",
    )
    .bind(id)
    .bind(store.id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(AppError::not_found)?;
    let lines: Vec<(Uuid, Option<Uuid>, String, String, String, i64, i64, i32, i64, Option<String>)> = sqlx::query_as(
        "SELECT id, variant_id, product_title, variant_title, sku, unit_price, unit_cost, quantity, line_total, image
           FROM order_lines WHERE order_id = $1 AND store_id = $2 ORDER BY product_title",
    )
    .bind(id)
    .bind(store.id)
    .fetch_all(&mut **tx)
    .await?;
    let events: Vec<(Uuid, String, Option<String>, Option<String>, String, String, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, kind, from_status, to_status, actor_name, note, created_at FROM order_events WHERE order_id = $1 AND store_id = $2 ORDER BY created_at",
    )
    .bind(id)
    .bind(store.id)
    .fetch_all(&mut **tx)
    .await?;

    let cogs: i64 = lines.iter().map(|l| l.6 * i64::from(l.7)).sum();
    let item_count: i64 = lines.iter().map(|l| i64::from(l.7)).sum();
    // Gross profit: everything collected minus product cost and what the merchant paid out.
    let revenue = order.total;
    let status = OrderStatus::parse(&order.status).unwrap_or(OrderStatus::Pending);
    let tracking = format!("{}/track/{}", state.config.origin_for(&store.hostname), order.public_id);
    let wa_customer = format!(
        "https://wa.me/{}?text={}",
        iraq::whatsapp_number(&order.phone),
        urlencode(&format!(
            "مرحباً {}، بخصوص طلبك رقم #{} من {}.\nتتبع الطلب: {tracking}",
            order.customer_name, order.number, store.name
        ))
    );
    let items: Vec<String> = lines.iter().map(|l| format!("- {} {} × {}", l.2, l.3, l.7)).collect();
    let wa_courier = format!(
        "https://wa.me/?text={}",
        urlencode(&format!(
            "طلب #{} — {}\nالزبون: {}\nالهاتف: {}\nالعنوان: {} — {}\n{}\nالمبلغ المطلوب: {}",
            order.number,
            store.name,
            order.customer_name,
            order.phone,
            order.governorate,
            order.address,
            items.join("\n"),
            sumah_domain::money::format_minor(order.total, store.currency)
        ))
    );
    Ok(json!({
        "id": order.id, "number": order.number, "publicId": order.public_id, "status": order.status, "paymentStatus": order.payment_status,
        "customerName": order.customer_name, "phone": order.phone, "governorate": order.governorate, "address": order.address,
        "notes": order.notes, "total": order.total, "currency": order.currency, "itemCount": item_count, "channel": order.channel,
        "createdAt": order.created_at, "updatedAt": order.updated_at, "subtotal": order.subtotal, "discount": order.discount,
        "deliveryFee": order.delivery_fee, "promoCode": order.promo_code, "deliveryCost": order.delivery_cost, "extraCost": order.extra_cost,
        "cogs": cogs, "grossProfit": revenue - cogs - order.delivery_cost - order.extra_cost,
        "lines": lines.iter().map(|l| json!({ "id": l.0, "variantId": l.1, "productTitle": l.2, "variantTitle": l.3, "sku": l.4,
            "unitPrice": l.5, "unitCost": l.6, "quantity": l.7, "lineTotal": l.8, "image": l.9 })).collect::<Vec<_>>(),
        "events": events.iter().map(|e| json!({ "id": e.0, "kind": e.1, "fromStatus": e.2, "toStatus": e.3, "actorName": e.4, "note": e.5, "createdAt": e.6 })).collect::<Vec<_>>(),
        "allowedTransitions": status.allowed_next().iter().map(|s| s.as_str()).collect::<Vec<_>>(),
        "trackingUrl": tracking, "whatsapp": { "customer": wa_customer, "courier": wa_courier }, "version": order.version,
    }))
}

pub fn urlencode(text: &str) -> String {
    let mut out = String::with_capacity(text.len() * 3);
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// Moves an order through the state machine; restocks when the target releases stock.
pub async fn transition(tx: &mut Tx, store: &Store, id: Uuid, to: OrderStatus, version: i32, actor: &Actor, note: &str) -> AppResult<()> {
    let (current, current_version): (String, i32) =
        sqlx::query_as("SELECT status, version FROM orders WHERE id = $1 AND store_id = $2 FOR UPDATE")
            .bind(id)
            .bind(store.id)
            .fetch_optional(&mut **tx)
            .await?
            .ok_or_else(AppError::not_found)?;
    if current_version != version {
        return Err(AppError::stale());
    }
    let from = OrderStatus::parse(&current).ok_or_else(|| AppError::Internal(anyhow::anyhow!("bad status {current}")))?;
    if !from.can_transition_to(to) {
        return Err(AppError::conflict(format!(
            "لا يمكن نقل الطلب من «{}» إلى «{}».",
            from.label_ar(),
            to.label_ar()
        )));
    }
    let payment = match to {
        OrderStatus::Delivered => "paid",
        OrderStatus::Returned if from == OrderStatus::Delivered => "refunded",
        _ => "",
    };
    sqlx::query(
        "UPDATE orders SET status = $1, version = version + 1, updated_at = now(),
                payment_status = CASE WHEN $2 = '' THEN payment_status ELSE $2 END,
                delivered_at = CASE WHEN $1 = 'delivered' THEN now() WHEN $1 = 'returned' THEN NULL ELSE delivered_at END
          WHERE id = $3 AND store_id = $4",
    )
    .bind(to.as_str())
    .bind(payment)
    .bind(id)
    .bind(store.id)
    .execute(&mut **tx)
    .await?;
    if to.releases_stock() {
        let lines: Vec<(Uuid, i32)> = sqlx::query_as("SELECT variant_id, quantity FROM order_lines WHERE order_id = $1 AND store_id = $2 AND variant_id IS NOT NULL ORDER BY variant_id")
            .bind(id)
            .bind(store.id)
            .fetch_all(&mut **tx)
            .await?;
        let reason = if to == OrderStatus::Returned { "return" } else { "cancel" };
        for (variant_id, quantity) in lines {
            sqlx::query("UPDATE variants SET available = available + $1 WHERE id = $2 AND store_id = $3")
                .bind(quantity)
                .bind(variant_id)
                .bind(store.id)
                .execute(&mut **tx)
                .await?;
            sqlx::query(
                "INSERT INTO inventory_movements (store_id, variant_id, delta, reason, order_id, actor_name) VALUES ($1,$2,$3,$4,$5,$6)",
            )
            .bind(store.id)
            .bind(variant_id)
            .bind(quantity)
            .bind(reason)
            .bind(id)
            .bind(&actor.name)
            .execute(&mut **tx)
            .await?;
        }
    }
    event(
        tx,
        store.id,
        id,
        "status",
        Some(from),
        Some(to),
        actor.user_id,
        &actor.name,
        note.trim(),
    )
    .await?;
    Ok(())
}
