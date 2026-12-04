use super::PageQuery;
use crate::{
    auth::{Auth, Role},
    commerce::orders::{self, Actor, Channel, OrderSummary, PlaceOrder, SUMMARY_COLUMNS},
    db,
    error::{AppError, AppResult},
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::header,
    response::{Html, IntoResponse},
    Json,
};
use chrono::NaiveDate;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use sumah_domain::OrderStatus;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct OrderFilter {
    status: Option<String>,
    q: Option<String>,
    from: Option<NaiveDate>,
    to: Option<NaiveDate>,
    channel: Option<String>,
    #[serde(flatten)]
    page: PageQuery,
}

const FILTER: &str = "o.store_id = $1
   AND ($2::text IS NULL OR o.status = $2)
   AND ($3::text IS NULL OR o.customer_name ILIKE '%' || $3 || '%' OR o.phone LIKE '%' || $3 || '%' OR o.number::text = $3)
   AND ($4::date IS NULL OR (o.created_at AT TIME ZONE 'Asia/Baghdad')::date >= $4)
   AND ($5::date IS NULL OR (o.created_at AT TIME ZONE 'Asia/Baghdad')::date <= $5)
   AND ($6::text IS NULL OR o.channel = $6)";

pub async fn list(State(state): State<AppState>, auth: Auth, Query(f): Query<OrderFilter>) -> AppResult<Json<Value>> {
    let store = &auth.store;
    let status = f.status.filter(|s| OrderStatus::parse(s).is_some());
    let q = f.q.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
    let channel = f.channel.filter(|c| c == "web" || c == "staff");
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let items: Vec<OrderSummary> = sqlx::query_as(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM orders o WHERE {FILTER} ORDER BY o.created_at DESC LIMIT $7 OFFSET $8"
    ))
    .bind(store.id)
    .bind(&status)
    .bind(&q)
    .bind(f.from)
    .bind(f.to)
    .bind(&channel)
    .bind(limit)
    .bind(offset)
    .fetch_all(&mut *tx)
    .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*) FROM orders o WHERE {FILTER}"))
        .bind(store.id)
        .bind(&status)
        .bind(&q)
        .bind(f.from)
        .bind(f.to)
        .bind(&channel)
        .fetch_one(&mut *tx)
        .await?;
    let counts: Vec<(String, i64)> = sqlx::query_as(&format!(
        "SELECT o.status, count(*) FROM orders o WHERE {} GROUP BY o.status",
        FILTER.replace("($2::text IS NULL OR o.status = $2)", "($2::text IS NULL OR true)")
    ))
    .bind(store.id)
    .bind(&status)
    .bind(&q)
    .bind(f.from)
    .bind(f.to)
    .bind(&channel)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let status_counts: HashMap<&str, i64> = OrderStatus::ALL
        .iter()
        .map(|s| {
            (
                s.as_str(),
                counts.iter().find(|(name, _)| name == s.as_str()).map(|(_, n)| *n).unwrap_or(0),
            )
        })
        .collect();
    Ok(Json(json!({ "items": items, "total": total, "statusCounts": status_counts })))
}

pub async fn get(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let order = orders::load(&state, &mut tx, &auth.store, id).await?;
    tx.commit().await?;
    Ok(Json(order))
}

pub async fn create(State(state): State<AppState>, auth: Auth, Json(input): Json<PlaceOrder>) -> AppResult<Json<Value>> {
    let actor = Actor {
        user_id: auth.user_id,
        name: auth.actor_name(),
    };
    let id = orders::place(&state, &auth.store, input, Channel::Staff, Some(actor)).await?;
    crate::audit::record_now(
        &state,
        &auth,
        "order.create",
        "order",
        Some(id.to_string()),
        json!({ "channel": "staff" }),
    )
    .await?;
    get(State(state), auth, Path(id)).await
}

#[derive(Deserialize)]
pub struct TransitionInput {
    to: String,
    #[serde(default)]
    note: String,
    version: i32,
}

pub async fn transition(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<TransitionInput>,
) -> AppResult<Json<Value>> {
    let to = OrderStatus::parse(&input.to).ok_or_else(|| AppError::invalid("to", "حالة غير معروفة."))?;
    if input.note.chars().count() > 500 {
        return Err(AppError::invalid("note", "الملاحظة طويلة جداً."));
    }
    let actor = Actor {
        user_id: auth.user_id,
        name: auth.actor_name(),
    };
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    orders::transition(&mut tx, &auth.store, id, to, input.version, &actor, &input.note).await?;
    let order = orders::load(&state, &mut tx, &auth.store, id).await?;
    crate::audit::record(
        &mut tx,
        &auth,
        "order.status",
        "order",
        Some(id.to_string()),
        json!({ "number": order["number"], "to": to.as_str(), "note": input.note }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(order))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchInput {
    address: Option<String>,
    notes: Option<String>,
    delivery_cost: Option<i64>,
    extra_cost: Option<i64>,
    version: i32,
}

pub async fn patch(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<PatchInput>,
) -> AppResult<Json<Value>> {
    if input.delivery_cost.is_some_and(|c| c < 0) || input.extra_cost.is_some_and(|c| c < 0) {
        return Err(AppError::invalid("deliveryCost", "التكلفة لا يمكن أن تكون سالبة."));
    }
    if (input.delivery_cost.is_some() || input.extra_cost.is_some()) && auth.role < Role::Manager {
        return Err(AppError::forbidden());
    }
    if input.address.as_deref().is_some_and(|a| a.trim().chars().count() < 3) {
        return Err(AppError::invalid("address", "اكتب العنوان بالتفصيل."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let updated = sqlx::query(
        "UPDATE orders SET address = coalesce($1, address), notes = coalesce($2, notes), delivery_cost = coalesce($3, delivery_cost),
                extra_cost = coalesce($4, extra_cost), version = version + 1, updated_at = now()
          WHERE id = $5 AND store_id = $6 AND version = $7",
    )
    .bind(input.address.as_deref().map(str::trim))
    .bind(input.notes.as_deref().map(str::trim))
    .bind(input.delivery_cost)
    .bind(input.extra_cost)
    .bind(id)
    .bind(auth.store.id)
    .bind(input.version)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() == 0 {
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM orders WHERE id = $1 AND store_id = $2)")
            .bind(id)
            .bind(auth.store.id)
            .fetch_one(&mut *tx)
            .await?;
        return Err(if exists { AppError::stale() } else { AppError::not_found() });
    }
    orders::event(
        &mut tx,
        auth.store.id,
        id,
        "edited",
        None,
        None,
        auth.user_id,
        &auth.actor_name(),
        "تعديل بيانات الطلب",
    )
    .await?;
    let order = orders::load(&state, &mut tx, &auth.store, id).await?;
    crate::audit::record(
        &mut tx,
        &auth,
        "order.edit",
        "order",
        Some(id.to_string()),
        json!({ "number": order["number"], "deliveryCost": input.delivery_cost, "extraCost": input.extra_cost, "address": input.address.is_some(), "notes": input.notes.is_some() }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(order))
}

fn esc(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub async fn receipt(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<impl IntoResponse> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let o = orders::load(&state, &mut tx, &auth.store, id).await?;
    tx.commit().await?;
    let money = |key: &str| sumah_domain::money::format_minor(o[key].as_i64().unwrap_or(0), auth.store.currency);
    let rows: String = o["lines"]
        .as_array()
        .map(|lines| {
            lines
                .iter()
                .map(|l| {
                    format!(
                        "<tr><td>{} {}</td><td>{}</td><td>{}</td></tr>",
                        esc(l["productTitle"].as_str().unwrap_or("")),
                        esc(l["variantTitle"].as_str().unwrap_or("")),
                        l["quantity"],
                        sumah_domain::money::format_minor(l["lineTotal"].as_i64().unwrap_or(0), auth.store.currency)
                    )
                })
                .collect()
        })
        .unwrap_or_default();
    let created = o["createdAt"].as_str().unwrap_or("").chars().take(10).collect::<String>();
    // The receipt prints itself, so it gets its own policy allowing its inline script.
    let csp = [(
        header::CONTENT_SECURITY_POLICY,
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'",
    )];
    Ok((
        csp,
        Html(format!(
            r#"<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>وصل #{num}</title>
<style>body{{font-family:Tajawal,system-ui,sans-serif;max-width:380px;margin:24px auto;color:#0B1220}}h1{{font-size:20px;margin:0}}
table{{width:100%;border-collapse:collapse;margin:12px 0}}td{{padding:6px 0;border-bottom:1px dashed #CBD5E1;font-size:14px}}td:last-child{{text-align:left}}
.row{{display:flex;justify-content:space-between;font-size:14px;margin:4px 0}}.total{{font-weight:700;font-size:17px}}small{{color:#475569}}
@media print{{button{{display:none}}}}</style></head><body onload="window.print()">
<h1>{store}</h1><small>وصل طلب #{num} — {created}</small>
<p><b>الزبون:</b> {name}<br><b>الهاتف:</b> <span dir="ltr">{phone}</span><br><b>العنوان:</b> {gov} — {addr}</p>
<table>{rows}</table>
<div class="row"><span>المجموع</span><span>{subtotal}</span></div>
<div class="row"><span>الخصم</span><span>{discount}</span></div>
<div class="row"><span>التوصيل</span><span>{delivery}</span></div>
<div class="row total"><span>المطلوب عند الاستلام</span><span>{total}</span></div>
<p><small>{notes}</small></p><button onclick="window.print()">طباعة</button></body></html>"#,
            num = o["number"],
            store = esc(&auth.store.name),
            name = esc(o["customerName"].as_str().unwrap_or("")),
            phone = esc(o["phone"].as_str().unwrap_or("")),
            gov = esc(o["governorate"].as_str().unwrap_or("")),
            addr = esc(o["address"].as_str().unwrap_or("")),
            notes = esc(o["notes"].as_str().unwrap_or("")),
            subtotal = money("subtotal"),
            discount = money("discount"),
            delivery = money("deliveryFee"),
            total = money("total"),
        )),
    ))
}
