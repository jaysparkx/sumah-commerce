//! Dashboard, reports, CSV export and notifications. All aggregation happens in SQL.
//! Revenue = collected totals of delivered orders, dated by delivery (Asia/Baghdad).

use crate::{
    auth::{Auth, Role},
    commerce::orders::{OrderSummary, SUMMARY_COLUMNS},
    db::{self, Tx},
    error::{AppError, AppResult},
    state::AppState,
};
use axum::{
    extract::{Query, State},
    http::header,
    response::{IntoResponse, Response},
    Json,
};
use chrono::{Datelike, Duration, NaiveDate, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sumah_domain::OrderStatus;
use uuid::Uuid;

const BAGHDAD_DAY: &str = "(%s AT TIME ZONE 'Asia/Baghdad')::date";

fn day(column: &str) -> String {
    BAGHDAD_DAY.replace("%s", column)
}

fn today() -> NaiveDate {
    (Utc::now() + Duration::hours(3)).date_naive()
}

struct Totals {
    revenue: i64,
    delivered: i64,
    cogs: i64,
    delivery_costs: i64,
    extra_costs: i64,
    expenses: i64,
}

async fn totals(tx: &mut Tx, store_id: Uuid, from: NaiveDate, to: NaiveDate) -> AppResult<Totals> {
    let delivered_day = day("o.delivered_at");
    let row: (i64, i64, i64, i64, i64) = sqlx::query_as(&format!(
        "SELECT coalesce(sum(o.total),0)::bigint, count(*),
                coalesce(sum((SELECT sum(l.unit_cost * l.quantity) FROM order_lines l WHERE l.order_id = o.id)),0)::bigint,
                coalesce(sum(o.delivery_cost),0)::bigint, coalesce(sum(o.extra_cost),0)::bigint
           FROM orders o WHERE o.store_id = $1 AND o.status = 'delivered' AND {delivered_day} BETWEEN $2 AND $3"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_one(&mut **tx)
    .await?;
    let expenses: i64 =
        sqlx::query_scalar("SELECT coalesce(sum(amount),0)::bigint FROM expenses WHERE store_id = $1 AND spent_on BETWEEN $2 AND $3")
            .bind(store_id)
            .bind(from)
            .bind(to)
            .fetch_one(&mut **tx)
            .await?;
    Ok(Totals {
        revenue: row.0,
        delivered: row.1,
        cogs: row.2,
        delivery_costs: row.3,
        extra_costs: row.4,
        expenses,
    })
}

impl Totals {
    fn gross(&self) -> i64 {
        self.revenue - self.cogs - self.delivery_costs - self.extra_costs
    }
}

async fn series(tx: &mut Tx, store_id: Uuid, from: NaiveDate, to: NaiveDate) -> AppResult<Vec<Value>> {
    let rows: Vec<(NaiveDate, i64, i64, i64)> = sqlx::query_as(&format!(
        "WITH days AS (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS d)
         SELECT d,
           coalesce((SELECT sum(o.total) FROM orders o WHERE o.store_id = $1 AND o.status = 'delivered' AND {dd} = d),0)::bigint,
           (SELECT count(*) FROM orders o WHERE o.store_id = $1 AND {cd} = d),
           coalesce((SELECT sum(o.total - o.delivery_cost - o.extra_cost - (SELECT coalesce(sum(l.unit_cost * l.quantity),0) FROM order_lines l WHERE l.order_id = o.id))
                       FROM orders o WHERE o.store_id = $1 AND o.status = 'delivered' AND {dd} = d),0)::bigint
         FROM days ORDER BY d",
        dd = day("o.delivered_at"),
        cd = day("o.created_at")
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut **tx)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(date, revenue, orders, profit)| json!({ "date": date, "revenue": revenue, "orders": orders, "profit": profit }))
        .collect())
}

async fn top_products(tx: &mut Tx, store_id: Uuid, from: NaiveDate, to: NaiveDate, limit: i64) -> AppResult<Vec<Value>> {
    let rows: Vec<(Option<Uuid>, String, Option<String>, i64, i64)> = sqlx::query_as(&format!(
        "SELECT l.product_id, max(l.product_title), max(l.image), sum(l.quantity)::bigint, sum(l.line_total)::bigint
           FROM order_lines l JOIN orders o ON o.id = l.order_id
          WHERE o.store_id = $1 AND o.status = 'delivered' AND {} BETWEEN $2 AND $3
          GROUP BY l.product_id ORDER BY 5 DESC LIMIT $4",
        day("o.delivered_at")
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .bind(limit)
    .fetch_all(&mut **tx)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| json!({ "productId": r.0, "title": r.1, "image": r.2, "quantity": r.3, "revenue": r.4 }))
        .collect())
}

#[derive(Deserialize)]
pub struct RangeQuery {
    range: Option<String>,
}

pub async fn dashboard(State(state): State<AppState>, auth: Auth, Query(q): Query<RangeQuery>) -> AppResult<Json<Value>> {
    let to = today();
    let range = q.range.unwrap_or_else(|| "30d".into());
    let from = match range.as_str() {
        "today" => to,
        "7d" => to - Duration::days(6),
        "month" => to.with_day(1).unwrap_or(to),
        _ => to - Duration::days(29),
    };
    let store_id = auth.store.id;
    let mut tx = db::tenant_tx(&state.pool, store_id).await?;
    let t = totals(&mut tx, store_id, from, to).await?;
    let created_day = day("created_at");
    let (orders, pending): (i64, i64) = sqlx::query_as(&format!(
        "SELECT count(*) FILTER (WHERE {created_day} BETWEEN $2 AND $3), count(*) FILTER (WHERE status = 'pending') FROM orders WHERE store_id = $1"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_one(&mut *tx)
    .await?;
    let new_customers: i64 = sqlx::query_scalar(&format!(
        "SELECT count(*) FROM customers WHERE store_id = $1 AND {created_day} BETWEEN $2 AND $3"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_one(&mut *tx)
    .await?;
    let counts: Vec<(String, i64)> = sqlx::query_as(&format!(
        "SELECT status, count(*) FROM orders WHERE store_id = $1 AND {created_day} BETWEEN $2 AND $3 GROUP BY status"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    let low_stock: Vec<(Uuid, Uuid, String, String, i32, i32)> = sqlx::query_as(
        "SELECT v.id, p.id, p.title, v.title, v.available, v.low_stock_threshold FROM variants v JOIN products p ON p.id = v.product_id
          WHERE v.store_id = $1 AND NOT v.archived AND p.status = 'active' AND v.available <= v.low_stock_threshold ORDER BY v.available LIMIT 8",
    )
    .bind(store_id)
    .fetch_all(&mut *tx)
    .await?;
    let recent: Vec<OrderSummary> = sqlx::query_as(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM orders o WHERE o.store_id = $1 ORDER BY o.created_at DESC LIMIT 8"
    ))
    .bind(store_id)
    .fetch_all(&mut *tx)
    .await?;
    let series = series(&mut tx, store_id, from, to).await?;
    let top = top_products(&mut tx, store_id, from, to, 5).await?;
    tx.commit().await?;
    let gross = t.gross();
    let show_money = auth.role >= Role::Manager;
    let money = |v: i64| if show_money { json!(v) } else { Value::Null };
    Ok(Json(json!({
        "currency": auth.store.currency.code(), "range": range,
        "kpis": {
            "revenue": money(t.revenue), "orders": orders,
            "avgOrderValue": money(if t.delivered > 0 { t.revenue / t.delivered } else { 0 }),
            "grossProfit": money(gross), "expenses": money(t.expenses), "netProfit": money(gross - t.expenses),
            "newCustomers": new_customers, "pendingOrders": pending,
        },
        "series": series,
        "statusCounts": OrderStatus::ALL.iter().map(|s| (s.as_str().to_string(), json!(counts.iter().find(|c| c.0 == s.as_str()).map(|c| c.1).unwrap_or(0)))).collect::<serde_json::Map<_, _>>(),
        "topProducts": top,
        "lowStock": low_stock.into_iter().map(|r| json!({ "variantId": r.0, "productId": r.1, "productTitle": r.2, "variantTitle": r.3, "available": r.4, "lowStockThreshold": r.5 })).collect::<Vec<_>>(),
        "recentOrders": recent,
    })))
}

#[derive(Deserialize)]
pub struct PeriodQuery {
    from: Option<NaiveDate>,
    to: Option<NaiveDate>,
}

impl PeriodQuery {
    fn resolve(&self) -> AppResult<(NaiveDate, NaiveDate)> {
        let to = self.to.unwrap_or_else(today);
        let from = self.from.unwrap_or(to - Duration::days(29));
        if from > to || (to - from).num_days() > 366 * 2 {
            return Err(AppError::invalid("from", "اختر فترة صحيحة (حتى سنتين)."));
        }
        Ok((from, to))
    }
}

pub async fn reports(State(state): State<AppState>, auth: Auth, Query(q): Query<PeriodQuery>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let (from, to) = q.resolve()?;
    let store_id = auth.store.id;
    let mut tx = db::tenant_tx(&state.pool, store_id).await?;
    let t = totals(&mut tx, store_id, from, to).await?;
    let created_day = day("o.created_at");
    let delivered_day = day("o.delivered_at");
    let (orders, cancelled, returned): (i64, i64, i64) = sqlx::query_as(&format!(
        "SELECT count(*), count(*) FILTER (WHERE status IN ('cancelled','rejected')), count(*) FILTER (WHERE status = 'returned')
           FROM orders o WHERE o.store_id = $1 AND {created_day} BETWEEN $2 AND $3"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_one(&mut *tx)
    .await?;
    let by_category: Vec<(Option<String>, i64, i64)> = sqlx::query_as(&format!(
        "SELECT c.name, sum(l.line_total)::bigint, sum(l.quantity)::bigint FROM order_lines l JOIN orders o ON o.id = l.order_id
           LEFT JOIN categories c ON c.id = l.category_id
          WHERE o.store_id = $1 AND o.status = 'delivered' AND {delivered_day} BETWEEN $2 AND $3 GROUP BY c.name ORDER BY 2 DESC"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    let top_customers: Vec<(Option<Uuid>, String, String, i64, i64)> = sqlx::query_as(&format!(
        "SELECT o.customer_id, max(o.customer_name), o.phone, count(*), sum(o.total)::bigint FROM orders o
          WHERE o.store_id = $1 AND o.status = 'delivered' AND {delivered_day} BETWEEN $2 AND $3
          GROUP BY o.customer_id, o.phone ORDER BY 5 DESC LIMIT 10"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    let by_channel: Vec<(String, i64, i64)> = sqlx::query_as(&format!(
        "SELECT o.channel, count(*), coalesce(sum(o.total) FILTER (WHERE o.status = 'delivered'),0)::bigint FROM orders o
          WHERE o.store_id = $1 AND {created_day} BETWEEN $2 AND $3 GROUP BY o.channel"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    let by_governorate: Vec<(String, i64, i64)> = sqlx::query_as(&format!(
        "SELECT o.governorate, count(*), coalesce(sum(o.total) FILTER (WHERE o.status = 'delivered'),0)::bigint FROM orders o
          WHERE o.store_id = $1 AND {created_day} BETWEEN $2 AND $3 GROUP BY o.governorate ORDER BY 2 DESC"
    ))
    .bind(store_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    let series = series(&mut tx, store_id, from, to).await?;
    let top = top_products(&mut tx, store_id, from, to, 10).await?;
    tx.commit().await?;
    let gross = t.gross();
    Ok(Json(json!({
        "currency": auth.store.currency.code(), "from": from, "to": to, "revenue": t.revenue, "orders": orders, "delivered": t.delivered,
        "cancelled": cancelled, "returned": returned, "avgOrderValue": if t.delivered > 0 { t.revenue / t.delivered } else { 0 },
        "cogs": t.cogs, "deliveryCosts": t.delivery_costs, "extraCosts": t.extra_costs, "grossProfit": gross, "expenses": t.expenses,
        "netProfit": gross - t.expenses, "series": series,
        "byCategory": by_category.into_iter().map(|r| json!({ "name": r.0.unwrap_or_else(|| "بدون قسم".into()), "revenue": r.1, "quantity": r.2 })).collect::<Vec<_>>(),
        "topProducts": top,
        "topCustomers": top_customers.into_iter().map(|r| json!({ "customerId": r.0, "name": r.1, "phone": r.2, "orders": r.3, "total": r.4 })).collect::<Vec<_>>(),
        "byChannel": by_channel.into_iter().map(|r| json!({ "channel": r.0, "orders": r.1, "revenue": r.2 })).collect::<Vec<_>>(),
        "byGovernorate": by_governorate.into_iter().map(|r| json!({ "governorate": r.0, "orders": r.1, "revenue": r.2 })).collect::<Vec<_>>(),
    })))
}

fn csv_field(value: &str) -> String {
    // Quote everything and neutralise spreadsheet formula injection.
    let safe = if value.starts_with(['=', '+', '-', '@']) {
        format!("'{value}")
    } else {
        value.to_string()
    };
    format!("\"{}\"", safe.replace('"', "\"\""))
}

pub async fn orders_csv(State(state): State<AppState>, auth: Auth, Query(q): Query<PeriodQuery>) -> AppResult<Response> {
    auth.require(Role::Manager)?;
    let (from, to) = q.resolve()?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows: Vec<(
        i64,
        String,
        String,
        String,
        String,
        String,
        i64,
        i64,
        i64,
        i64,
        String,
        chrono::DateTime<Utc>,
    )> = sqlx::query_as(&format!(
        "SELECT number, status, customer_name, phone, governorate, address, subtotal, discount, delivery_fee, total, channel, created_at
           FROM orders o WHERE store_id = $1 AND {} BETWEEN $2 AND $3 ORDER BY created_at",
        day("o.created_at")
    ))
    .bind(auth.store.id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let mut out = String::from("\u{FEFF}رقم الطلب,الحالة,الزبون,الهاتف,المحافظة,العنوان,المجموع,الخصم,التوصيل,الإجمالي,القناة,التاريخ\n");
    for r in rows {
        let status = OrderStatus::parse(&r.1).map(|s| s.label_ar()).unwrap_or("");
        out.push_str(
            &[
                r.0.to_string(),
                csv_field(status),
                csv_field(&r.2),
                csv_field(&r.3),
                csv_field(&r.4),
                csv_field(&r.5),
                r.6.to_string(),
                r.7.to_string(),
                r.8.to_string(),
                r.9.to_string(),
                csv_field(&r.10),
                r.11.to_rfc3339(),
            ]
            .join(","),
        );
        out.push('\n');
    }
    Ok((
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8".to_string()),
            (
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"orders-{from}-{to}.csv\""),
            ),
        ],
        out,
    )
        .into_response())
}

pub async fn notifications(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let items: Vec<(Uuid, String, String, String, Option<Uuid>, Option<chrono::DateTime<Utc>>, chrono::DateTime<Utc>)> =
        sqlx::query_as("SELECT id, kind, title, body, order_id, read_at, created_at FROM notifications WHERE store_id = $1 ORDER BY created_at DESC LIMIT 50")
            .bind(auth.store.id)
            .fetch_all(&mut *tx)
            .await?;
    let unread: i64 = sqlx::query_scalar("SELECT count(*) FROM notifications WHERE store_id = $1 AND read_at IS NULL")
        .bind(auth.store.id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({
        "items": items.into_iter().map(|n| json!({ "id": n.0, "kind": n.1, "title": n.2, "body": n.3, "orderId": n.4, "readAt": n.5, "createdAt": n.6 })).collect::<Vec<_>>(),
        "unread": unread,
    })))
}

#[derive(Deserialize)]
pub struct ReadInput {
    ids: Option<Vec<Uuid>>,
    all: Option<bool>,
}

pub async fn mark_read(State(state): State<AppState>, auth: Auth, Json(input): Json<ReadInput>) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    if input.all == Some(true) {
        sqlx::query("UPDATE notifications SET read_at = now() WHERE store_id = $1 AND read_at IS NULL")
            .bind(auth.store.id)
            .execute(&mut *tx)
            .await?;
    } else if let Some(ids) = input.ids {
        sqlx::query("UPDATE notifications SET read_at = now() WHERE store_id = $1 AND id = ANY($2) AND read_at IS NULL")
            .bind(auth.store.id)
            .bind(&ids)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}
