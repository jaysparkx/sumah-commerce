//! Promotions, delivery zones and expenses.

use super::PageQuery;
use crate::{
    audit,
    auth::{Auth, Role},
    db,
    error::{AppError, AppResult},
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sumah_domain::iraq::{is_governorate, GOVERNORATES};
use uuid::Uuid;

// ---------- promotions ----------

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Promotion {
    id: Uuid,
    name: String,
    code: Option<String>,
    kind: String,
    value: i64,
    scope: String,
    target_id: Option<Uuid>,
    min_subtotal: i64,
    starts_at: Option<DateTime<Utc>>,
    ends_at: Option<DateTime<Utc>>,
    usage_limit: Option<i32>,
    usage_count: i32,
    active: bool,
}

const PROMO_SELECT: &str = "SELECT id, name, code, kind, value, scope, target_id, min_subtotal, starts_at, ends_at, usage_limit, usage_count, active FROM promotions";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromotionInput {
    name: String,
    code: Option<String>,
    kind: String,
    value: i64,
    scope: String,
    target_id: Option<Uuid>,
    #[serde(default)]
    min_subtotal: i64,
    starts_at: Option<DateTime<Utc>>,
    ends_at: Option<DateTime<Utc>>,
    usage_limit: Option<i32>,
    #[serde(default = "yes")]
    active: bool,
}

fn yes() -> bool {
    true
}

fn validate_promo(input: &PromotionInput) -> AppResult<Option<String>> {
    if input.name.trim().is_empty() {
        return Err(AppError::invalid("name", "اكتب اسم العرض."));
    }
    let code = input.code.as_deref().map(|c| c.trim().to_uppercase()).filter(|c| !c.is_empty());
    if code
        .as_deref()
        .is_some_and(|c| c.len() > 40 || !c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
    {
        return Err(AppError::invalid("code", "الرمز: أحرف إنجليزية وأرقام فقط."));
    }
    match input.kind.as_str() {
        "percent" if (1..=100).contains(&input.value) => {}
        "fixed" if input.value > 0 => {}
        _ => return Err(AppError::invalid("value", "قيمة الخصم غير صحيحة.")),
    }
    match (input.scope.as_str(), input.target_id) {
        ("all", _) | ("category", Some(_)) | ("product", Some(_)) => {}
        _ => return Err(AppError::invalid("targetId", "اختر القسم أو المنتج.")),
    }
    if input.min_subtotal < 0 || input.usage_limit.is_some_and(|l| l <= 0) {
        return Err(AppError::invalid("usageLimit", "القيم يجب أن تكون موجبة."));
    }
    if matches!((input.starts_at, input.ends_at), (Some(s), Some(e)) if s > e) {
        return Err(AppError::invalid("endsAt", "تاريخ الانتهاء قبل تاريخ البداية."));
    }
    Ok(code)
}

pub async fn promotions(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Vec<Promotion>>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows = sqlx::query_as(&format!("{PROMO_SELECT} WHERE store_id = $1 ORDER BY created_at DESC"))
        .bind(auth.store.id)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn save_promotion(
    State(state): State<AppState>,
    auth: Auth,
    id: Option<Path<Uuid>>,
    Json(input): Json<PromotionInput>,
) -> AppResult<Json<Promotion>> {
    auth.require(Role::Manager)?;
    let code = validate_promo(&input)?;
    let target = if input.scope == "all" { None } else { input.target_id };
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let id: Uuid = match id {
        None => sqlx::query_scalar(
            "INSERT INTO promotions (store_id, name, code, kind, value, scope, target_id, min_subtotal, starts_at, ends_at, usage_limit, active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id",
        )
        .bind(auth.store.id)
        .bind(input.name.trim())
        .bind(&code)
        .bind(&input.kind)
        .bind(input.value)
        .bind(&input.scope)
        .bind(target)
        .bind(input.min_subtotal)
        .bind(input.starts_at)
        .bind(input.ends_at)
        .bind(input.usage_limit)
        .bind(input.active)
        .fetch_one(&mut *tx)
        .await?,
        Some(Path(id)) => sqlx::query_scalar(
            "UPDATE promotions SET name=$2, code=$3, kind=$4, value=$5, scope=$6, target_id=$7, min_subtotal=$8, starts_at=$9, ends_at=$10, usage_limit=$11, active=$12
              WHERE store_id = $1 AND id = $13 RETURNING id",
        )
        .bind(auth.store.id)
        .bind(input.name.trim())
        .bind(&code)
        .bind(&input.kind)
        .bind(input.value)
        .bind(&input.scope)
        .bind(target)
        .bind(input.min_subtotal)
        .bind(input.starts_at)
        .bind(input.ends_at)
        .bind(input.usage_limit)
        .bind(input.active)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(AppError::not_found)?,
    };
    let row = sqlx::query_as(&format!("{PROMO_SELECT} WHERE store_id = $1 AND id = $2"))
        .bind(auth.store.id)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let saved: &Promotion = &row;
    audit::record(
        &mut tx,
        &auth,
        "promotion.save",
        "promotion",
        Some(id.to_string()),
        serde_json::to_value(saved).unwrap_or_default(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn create_promotion(state: State<AppState>, auth: Auth, input: Json<PromotionInput>) -> AppResult<Json<Promotion>> {
    save_promotion(state, auth, None, input).await
}

pub async fn update_promotion(
    state: State<AppState>,
    auth: Auth,
    id: Path<Uuid>,
    input: Json<PromotionInput>,
) -> AppResult<Json<Promotion>> {
    save_promotion(state, auth, Some(id), input).await
}

pub async fn delete_promotion(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let name: Option<String> = sqlx::query_scalar("DELETE FROM promotions WHERE id = $1 AND store_id = $2 RETURNING name")
        .bind(id)
        .bind(auth.store.id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(name) = name {
        audit::record(
            &mut tx,
            &auth,
            "promotion.delete",
            "promotion",
            Some(id.to_string()),
            json!({ "name": name }),
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- delivery zones ----------

#[derive(Serialize, Deserialize, sqlx::FromRow)]
pub struct Zone {
    governorate: String,
    fee: i64,
    active: bool,
}

async fn zone_list(tx: &mut db::Tx, store_id: Uuid) -> AppResult<Vec<Zone>> {
    let mut rows: Vec<Zone> = sqlx::query_as("SELECT governorate, fee, active FROM delivery_zones WHERE store_id = $1")
        .bind(store_id)
        .fetch_all(&mut **tx)
        .await?;
    rows.sort_by_key(|z| GOVERNORATES.iter().position(|g| *g == z.governorate).unwrap_or(usize::MAX));
    Ok(rows)
}

pub async fn zones(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Vec<Zone>>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows = zone_list(&mut tx, auth.store.id).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn save_zones(State(state): State<AppState>, auth: Auth, Json(input): Json<Vec<Zone>>) -> AppResult<Json<Vec<Zone>>> {
    auth.require(Role::Manager)?;
    if input.iter().any(|z| !is_governorate(&z.governorate) || z.fee < 0) {
        return Err(AppError::invalid("fee", "تحقق من المحافظات وأجور التوصيل."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    for zone in &input {
        sqlx::query(
            "INSERT INTO delivery_zones (store_id, governorate, fee, active) VALUES ($1,$2,$3,$4)
             ON CONFLICT (store_id, governorate) DO UPDATE SET fee = EXCLUDED.fee, active = EXCLUDED.active",
        )
        .bind(auth.store.id)
        .bind(&zone.governorate)
        .bind(zone.fee)
        .bind(zone.active)
        .execute(&mut *tx)
        .await?;
    }
    let rows = zone_list(&mut tx, auth.store.id).await?;
    audit::record(&mut tx, &auth, "delivery_zones.save", "delivery_zone", None, json!(input)).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

// ---------- expenses ----------

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Expense {
    id: Uuid,
    name: String,
    category: String,
    amount: i64,
    spent_on: NaiveDate,
    note: String,
}

#[derive(Deserialize)]
pub struct ExpenseFilter {
    from: Option<NaiveDate>,
    to: Option<NaiveDate>,
    #[serde(flatten)]
    page: PageQuery,
}

const EXPENSE_FILTER: &str = " WHERE store_id = $1 AND ($2::date IS NULL OR spent_on >= $2) AND ($3::date IS NULL OR spent_on <= $3)";

pub async fn expenses(State(state): State<AppState>, auth: Auth, Query(f): Query<ExpenseFilter>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let items: Vec<Expense> = sqlx::query_as(&format!("SELECT id, name, category, amount, spent_on, note FROM expenses{EXPENSE_FILTER} ORDER BY spent_on DESC, created_at DESC LIMIT $4 OFFSET $5"))
        .bind(auth.store.id)
        .bind(f.from)
        .bind(f.to)
        .bind(limit)
        .bind(offset)
        .fetch_all(&mut *tx)
        .await?;
    let (total, sum): (i64, i64) = sqlx::query_as(&format!(
        "SELECT count(*), coalesce(sum(amount),0)::bigint FROM expenses{EXPENSE_FILTER}"
    ))
    .bind(auth.store.id)
    .bind(f.from)
    .bind(f.to)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(
        json!({ "items": items, "total": total, "sum": sum, "currency": auth.store.currency.code() }),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    name: String,
    category: String,
    amount: i64,
    spent_on: NaiveDate,
    #[serde(default)]
    note: String,
}

const CATEGORIES: [&str; 7] = ["rent", "salaries", "utilities", "marketing", "supplies", "delivery", "other"];

async fn save_expense(state: AppState, auth: Auth, id: Option<Uuid>, input: ExpenseInput) -> AppResult<Json<Expense>> {
    auth.require(Role::Manager)?;
    if input.name.trim().is_empty() {
        return Err(AppError::invalid("name", "اكتب وصف المصروف."));
    }
    if input.amount <= 0 {
        return Err(AppError::invalid("amount", "المبلغ يجب أن يكون أكبر من صفر."));
    }
    if !CATEGORIES.contains(&input.category.as_str()) {
        return Err(AppError::invalid("category", "اختر التصنيف."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let row: Option<Expense> = match id {
        None => sqlx::query_as("INSERT INTO expenses (store_id, name, category, amount, spent_on, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, category, amount, spent_on, note")
            .bind(auth.store.id)
            .bind(input.name.trim())
            .bind(&input.category)
            .bind(input.amount)
            .bind(input.spent_on)
            .bind(input.note.trim())
            .fetch_optional(&mut *tx)
            .await?,
        Some(id) => sqlx::query_as("UPDATE expenses SET name=$2, category=$3, amount=$4, spent_on=$5, note=$6 WHERE store_id=$1 AND id=$7 RETURNING id, name, category, amount, spent_on, note")
            .bind(auth.store.id)
            .bind(input.name.trim())
            .bind(&input.category)
            .bind(input.amount)
            .bind(input.spent_on)
            .bind(input.note.trim())
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?,
    };
    if let Some(saved) = &row {
        let action = if id.is_some() { "expense.update" } else { "expense.create" };
        audit::record(
            &mut tx,
            &auth,
            action,
            "expense",
            Some(saved.id.to_string()),
            serde_json::to_value(saved).unwrap_or_default(),
        )
        .await?;
    }
    tx.commit().await?;
    row.map(Json).ok_or_else(AppError::not_found)
}

pub async fn create_expense(State(state): State<AppState>, auth: Auth, Json(input): Json<ExpenseInput>) -> AppResult<Json<Expense>> {
    save_expense(state, auth, None, input).await
}

pub async fn update_expense(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<ExpenseInput>,
) -> AppResult<Json<Expense>> {
    save_expense(state, auth, Some(id), input).await
}

pub async fn delete_expense(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let deleted: Option<(String, i64)> = sqlx::query_as("DELETE FROM expenses WHERE id = $1 AND store_id = $2 RETURNING name, amount")
        .bind(id)
        .bind(auth.store.id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some((name, amount)) = deleted {
        audit::record(
            &mut tx,
            &auth,
            "expense.delete",
            "expense",
            Some(id.to_string()),
            json!({ "name": name, "amount": amount }),
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}
