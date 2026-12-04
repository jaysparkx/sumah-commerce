//! Public storefront API: quote, checkout, order tracking, and platform signup.

use crate::{
    commerce::{
        orders::{self, Channel, PlaceOrder},
        pricing::{self, LineInput},
    },
    db,
    error::{AppError, AppResult},
    provision,
    rate_limit::{self, ClientIp},
    state::AppState,
    tenancy::Tenant,
};
use axum::{
    extract::{Path, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sumah_domain::text::is_valid_store_slug;
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuoteInput {
    lines: Vec<LineInput>,
    promo_code: Option<String>,
    governorate: Option<String>,
}

pub async fn quote(
    State(state): State<AppState>,
    Tenant(store): Tenant,
    ClientIp(ip): ClientIp,
    Json(input): Json<QuoteInput>,
) -> AppResult<Json<Value>> {
    state.limits.check(&format!("quote:{}:{ip}", store.id), rate_limit::QUOTE_PER_IP)?;
    if input.lines.len() > 50 {
        return Err(AppError::invalid("lines", "السلة كبيرة جداً."));
    }
    // Drop lines for variants that no longer exist instead of failing the whole cart.
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let ids: Vec<Uuid> = input.lines.iter().map(|l| l.variant_id).collect();
    let live: Vec<Uuid> = sqlx::query_scalar(
        "SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.store_id = $1 AND v.id = ANY($2) AND NOT v.archived AND p.status = 'active'",
    )
    .bind(store.id)
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    let lines: Vec<LineInput> = input.lines.into_iter().filter(|l| live.contains(&l.variant_id)).collect();
    if lines.is_empty() {
        tx.commit().await?;
        return Ok(Json(
            json!({ "currency": store.currency.code(), "lines": [], "subtotal": 0, "discount": 0, "deliveryFee": 0, "total": 0, "promo": null, "acceptingOrders": store.accepting_orders() }),
        ));
    }
    let quote = pricing::quote(
        &mut tx,
        &store,
        &lines,
        input.promo_code.as_deref(),
        input.governorate.as_deref(),
        None,
        false,
    )
    .await?;
    tx.commit().await?;
    Ok(Json(serde_json::to_value(quote).map_err(anyhow::Error::from)?))
}

pub async fn checkout(
    State(state): State<AppState>,
    Tenant(store): Tenant,
    ClientIp(ip): ClientIp,
    Json(input): Json<PlaceOrder>,
) -> AppResult<Json<Value>> {
    state
        .limits
        .check(&format!("checkout:{}:{ip}", store.id), rate_limit::CHECKOUT_PER_IP)?;
    let id = orders::place(&state, &store, input, Channel::Web, None).await?;
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let (number, public_id): (i64, String) = sqlx::query_as("SELECT number, public_id FROM orders WHERE id = $1 AND store_id = $2")
        .bind(id)
        .bind(store.id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(
        json!({ "number": number, "publicId": public_id, "trackingUrl": format!("/track/{public_id}") }),
    ))
}

pub async fn tracking_data(state: &AppState, store_id: Uuid, public_id: &str) -> AppResult<Value> {
    if public_id.len() > 40 {
        return Err(AppError::not_found());
    }
    let mut tx = db::tenant_tx(&state.pool, store_id).await?;
    let order: (Uuid, i64, String, DateTime<Utc>, i64, String, String) = sqlx::query_as(
        "SELECT id, number, status, created_at, total, currency, governorate FROM orders WHERE store_id = $1 AND public_id = $2",
    )
    .bind(store_id)
    .bind(public_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(AppError::not_found)?;
    let lines: Vec<(String, String, i32)> =
        sqlx::query_as("SELECT product_title, variant_title, quantity FROM order_lines WHERE order_id = $1 AND store_id = $2")
            .bind(order.0)
            .bind(store_id)
            .fetch_all(&mut *tx)
            .await?;
    let events: Vec<(Option<String>, DateTime<Utc>)> =
        sqlx::query_as("SELECT to_status, created_at FROM order_events WHERE order_id = $1 AND store_id = $2 AND to_status IS NOT NULL ORDER BY created_at")
            .bind(order.0)
            .bind(store_id)
            .fetch_all(&mut *tx)
            .await?;
    tx.commit().await?;
    Ok(json!({
        "number": order.1, "status": order.2, "createdAt": order.3, "total": order.4, "currency": order.5, "governorate": order.6,
        "lines": lines.into_iter().map(|l| json!({ "productTitle": l.0, "variantTitle": l.1, "quantity": l.2 })).collect::<Vec<_>>(),
        "events": events.into_iter().map(|e| json!({ "toStatus": e.0, "createdAt": e.1 })).collect::<Vec<_>>(),
    }))
}

pub async fn track(
    State(state): State<AppState>,
    Tenant(store): Tenant,
    ClientIp(ip): ClientIp,
    Path(public_id): Path<String>,
) -> AppResult<Json<Value>> {
    // Tracking ids are unguessable; the limit stops enumeration attempts anyway.
    state
        .limits
        .check(&format!("track:{}:{ip}", store.id), rate_limit::PUBLIC_READ_PER_IP)?;
    Ok(Json(tracking_data(&state, store.id, &public_id).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignupInput {
    store_name: String,
    slug: String,
    owner_name: String,
    username: String,
    password: String,
    #[serde(default = "iqd")]
    currency: String,
}

fn iqd() -> String {
    "IQD".into()
}

pub async fn signup(State(state): State<AppState>, ClientIp(ip): ClientIp, Json(input): Json<SignupInput>) -> AppResult<Json<Value>> {
    if !state.config.open_signup {
        return Err(AppError::not_found());
    }
    state.limits.check(&format!("signup:{ip}"), rate_limit::SIGNUP_PER_IP)?;
    let slug = input.slug.trim().to_lowercase();
    if !is_valid_store_slug(&slug) || ["www", "api", "admin", "store", "platform"].contains(&slug.as_str()) {
        return Err(AppError::invalid(
            "slug",
            "الرابط: أحرف إنجليزية صغيرة وأرقام وشرطات (3 أحرف على الأقل).",
        ));
    }
    let name = input.store_name.trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err(AppError::invalid("storeName", "اكتب اسم المتجر."));
    }
    if !["IQD", "USD"].contains(&input.currency.as_str()) {
        return Err(AppError::invalid("currency", "العملة غير مدعومة."));
    }
    let username = input.username.trim().to_lowercase();
    if username.len() < 3
        || !username
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
    {
        return Err(AppError::invalid("username", "اسم المستخدم: أحرف إنجليزية وأرقام."));
    }
    if input.password.chars().count() < 8 {
        return Err(AppError::invalid("password", "كلمة المرور 8 أحرف على الأقل."));
    }
    let hostname = state.config.store_hostname(&slug);
    let id = Uuid::new_v4();
    provision::create_store(&state, id, None, &slug, &hostname, name, &input.currency, false, "essential").await?;
    provision::add_member(&state, id, input.owner_name.trim(), &username, &input.password, "owner").await?;
    Ok(Json(
        json!({ "adminUrl": format!("{}/admin/", state.config.origin_for(&hostname)) }),
    ))
}
