use super::{Page, PageQuery};
use crate::{
    auth::{Auth, Role},
    commerce::orders::{OrderSummary, SUMMARY_COLUMNS},
    db,
    error::{AppError, AppResult},
    provision,
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

// ---------- customers ----------

#[derive(Deserialize)]
pub struct CustomerFilter {
    q: Option<String>,
    #[serde(flatten)]
    page: PageQuery,
}

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct CustomerRow {
    id: Uuid,
    name: String,
    phone: String,
    order_count: i64,
    total_spent: i64,
    last_order_at: Option<DateTime<Utc>>,
    notes: String,
}

const CUSTOMER_SELECT: &str = "SELECT c.id, c.name, c.phone, c.notes,
   (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
   (SELECT coalesce(sum(o.total),0)::bigint FROM orders o WHERE o.customer_id = c.id AND o.status = 'delivered') AS total_spent,
   (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.id) AS last_order_at
   FROM customers c";
const CUSTOMER_FILTER: &str =
    " WHERE c.store_id = $1 AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%' OR c.phone LIKE '%' || $2 || '%')";

pub async fn customers(State(state): State<AppState>, auth: Auth, Query(f): Query<CustomerFilter>) -> AppResult<Json<Value>> {
    let q = f.q.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let items: Vec<CustomerRow> = sqlx::query_as(&format!(
        "{CUSTOMER_SELECT}{CUSTOMER_FILTER} ORDER BY last_order_at DESC NULLS LAST LIMIT $3 OFFSET $4"
    ))
    .bind(auth.store.id)
    .bind(&q)
    .bind(limit)
    .bind(offset)
    .fetch_all(&mut *tx)
    .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*) FROM customers c{CUSTOMER_FILTER}"))
        .bind(auth.store.id)
        .bind(&q)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!(Page { items, total })))
}

async fn customer_detail(tx: &mut db::Tx, store_id: Uuid, id: Uuid) -> AppResult<Value> {
    let row: CustomerRow = sqlx::query_as(&format!("{CUSTOMER_SELECT} WHERE c.store_id = $1 AND c.id = $2"))
        .bind(store_id)
        .bind(id)
        .fetch_optional(&mut **tx)
        .await?
        .ok_or_else(AppError::not_found)?;
    let orders: Vec<OrderSummary> = sqlx::query_as(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM orders o WHERE o.store_id = $1 AND o.customer_id = $2 ORDER BY o.created_at DESC LIMIT 100"
    ))
    .bind(store_id)
    .bind(id)
    .fetch_all(&mut **tx)
    .await?;
    let mut value = serde_json::to_value(row).map_err(anyhow::Error::from)?;
    value["orders"] = json!(orders);
    Ok(value)
}

pub async fn customer(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let value = customer_detail(&mut tx, auth.store.id, id).await?;
    tx.commit().await?;
    Ok(Json(value))
}

#[derive(Deserialize)]
pub struct CustomerPatch {
    name: Option<String>,
    notes: Option<String>,
}

pub async fn update_customer(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<CustomerPatch>,
) -> AppResult<Json<Value>> {
    let name = input.name.as_deref().map(str::trim);
    if name.is_some_and(|n| n.is_empty() || n.chars().count() > 120) {
        return Err(AppError::invalid("name", "اكتب اسم الزبون."));
    }
    if input.notes.as_deref().is_some_and(|n| n.chars().count() > 2000) {
        return Err(AppError::invalid("notes", "الملاحظات طويلة جداً."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    sqlx::query("UPDATE customers SET name = coalesce($1, name), notes = coalesce($2, notes) WHERE id = $3 AND store_id = $4")
        .bind(name)
        .bind(input.notes.as_deref().map(str::trim))
        .bind(id)
        .bind(auth.store.id)
        .execute(&mut *tx)
        .await?;
    let value = customer_detail(&mut tx, auth.store.id, id).await?;
    crate::audit::record(
        &mut tx,
        &auth,
        "customer.update",
        "customer",
        Some(id.to_string()),
        json!({ "name": value["name"], "notesChanged": input.notes.is_some() }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(value))
}

// ---------- team ----------

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    user_id: Uuid,
    name: String,
    username: String,
    role: String,
    created_at: DateTime<Utc>,
}

async fn core_team(state: &AppState, auth: &Auth, action: &str, member: Value) -> AppResult<Value> {
    let token = auth.core_token.clone().ok_or_else(AppError::forbidden)?;
    let core = state.config.core.as_ref().ok_or_else(AppError::forbidden)?;
    let mut body = json!({ "storeId": auth.store.id, "token": token });
    if !member.is_null() {
        body["member"] = member;
    }
    let response = state
        .http
        .post(format!("{}/internal/v1/identity/{action}", core.origin))
        .bearer_auth(&core.identity_key)
        .json(&body)
        .send()
        .await
        .map_err(anyhow::Error::from)?;
    let status = response.status();
    let value: Value = response.json().await.unwrap_or_default();
    if !status.is_success() {
        let message = value["error"].as_str().unwrap_or("تعذّر تنفيذ الطلب في سُمعة.").to_string();
        return Err(AppError::new(
            axum::http::StatusCode::from_u16(status.as_u16()).unwrap_or(axum::http::StatusCode::BAD_GATEWAY),
            "core_refused",
            message,
        ));
    }
    Ok(value)
}

/// Core's team-list → the Store's `TeamMember` shape. Core ids are membership ids and are
/// used as `userId` for the PATCH/DELETE routes. Core roles: owner (organization owner),
/// admin (store grant with admin access) and sales.
fn core_member(m: &Value) -> Value {
    let role = match m["role"].as_str() {
        Some("owner") => "owner",
        Some("admin") => "manager",
        _ => "sales",
    };
    json!({ "userId": m["id"], "name": m["name"], "username": m["username"], "role": role, "createdAt": Value::Null })
}

async fn core_members(state: &AppState, auth: &Auth) -> AppResult<Vec<Value>> {
    let list = core_team(state, auth, "team-list", Value::Null).await?;
    Ok(list
        .as_array()
        .map(|rows| rows.iter().map(core_member).collect())
        .unwrap_or_default())
}

/// Store role → Core grant level (`team-edit.role`); owners cannot be re-assigned in Core.
fn core_grant(role: Role) -> &'static str {
    if role == Role::Sales {
        "sales"
    } else {
        "admin"
    }
}

pub async fn team(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    if auth.store.managed {
        return Ok(Json(json!(core_members(&state, &auth).await?)));
    }
    let rows: Vec<Member> = sqlx::query_as(
        "SELECT u.id AS user_id, u.name, u.username, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.store_id = $1 ORDER BY m.created_at",
    )
    .bind(auth.store.id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(json!(rows)))
}

#[derive(Deserialize)]
pub struct NewMember {
    name: String,
    username: String,
    password: String,
    role: String,
}

pub async fn add_member(State(state): State<AppState>, auth: Auth, Json(input): Json<NewMember>) -> AppResult<Json<Value>> {
    auth.require(Role::Owner)?;
    let username = input.username.trim().to_lowercase();
    if username.len() < 3
        || username.len() > 60
        || !username
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
    {
        return Err(AppError::invalid("username", "اسم المستخدم: 3 أحرف إنجليزية أو أرقام على الأقل."));
    }
    if input.password.chars().count() < 8 {
        return Err(AppError::invalid("password", "كلمة المرور 8 أحرف على الأقل."));
    }
    let Some(role) = Role::parse(&input.role) else {
        return Err(AppError::invalid("role", "اختر الصلاحية."));
    };
    if auth.store.managed {
        // Core's team-add accepts exactly {username, display_name, password, email?} and
        // always creates a sales grant; a higher level is applied with team-edit.
        let name = input.name.trim();
        if name.is_empty() || name.chars().count() > 120 {
            return Err(AppError::invalid("name", "اكتب الاسم."));
        }
        core_team(
            &state,
            &auth,
            "team-add",
            json!({ "username": username, "display_name": name, "password": input.password }),
        )
        .await?;
        let members = core_members(&state, &auth).await?;
        let mut member = members
            .into_iter()
            .find(|m| m["username"] == username)
            .ok_or_else(AppError::not_found)?;
        if role != Role::Sales {
            core_team(
                &state,
                &auth,
                "team-edit",
                json!({ "id": member["userId"], "name": name, "role": core_grant(role) }),
            )
            .await?;
            member["role"] = json!("manager");
        }
        crate::audit::record_now(
            &state,
            &auth,
            "team.add",
            "member",
            None,
            json!({ "username": username, "role": role.as_str() }),
        )
        .await?;
        return Ok(Json(member));
    }
    let user_id = provision::add_member(&state, auth.store.id, input.name.trim(), &username, &input.password, &input.role).await?;
    crate::audit::record_now(
        &state,
        &auth,
        "team.add",
        "member",
        Some(user_id.to_string()),
        json!({ "username": username, "role": role.as_str() }),
    )
    .await?;
    Ok(Json(
        json!({ "userId": user_id, "name": input.name.trim(), "username": username, "role": input.role, "createdAt": Utc::now() }),
    ))
}

#[derive(Deserialize)]
pub struct RoleInput {
    role: String,
}

async fn owners(state: &AppState, store_id: Uuid) -> AppResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT count(*) FROM memberships WHERE store_id = $1 AND role = 'owner'")
            .bind(store_id)
            .fetch_one(&state.pool)
            .await?,
    )
}

pub async fn update_member(
    State(state): State<AppState>,
    auth: Auth,
    Path(user_id): Path<Uuid>,
    Json(input): Json<RoleInput>,
) -> AppResult<Json<Value>> {
    auth.require(Role::Owner)?;
    let role = Role::parse(&input.role).ok_or_else(|| AppError::invalid("role", "اختر الصلاحية."))?;
    if auth.store.managed {
        // Core's team-edit requires the display name alongside any change.
        let members = core_members(&state, &auth).await?;
        let member = members
            .iter()
            .find(|m| m["userId"] == json!(user_id))
            .ok_or_else(AppError::not_found)?;
        if member["role"] == "owner" {
            return Err(AppError::rule("لا يمكن تغيير صلاحية مالك المتجر."));
        }
        core_team(
            &state,
            &auth,
            "team-edit",
            json!({ "id": user_id, "name": member["name"], "role": core_grant(role) }),
        )
        .await?;
        crate::audit::record_now(
            &state,
            &auth,
            "team.role",
            "member",
            Some(user_id.to_string()),
            json!({ "role": role.as_str() }),
        )
        .await?;
        return team(State(state), auth).await;
    }
    let current: Option<String> = sqlx::query_scalar("SELECT role FROM memberships WHERE store_id = $1 AND user_id = $2")
        .bind(auth.store.id)
        .bind(user_id)
        .fetch_optional(&state.pool)
        .await?;
    let current = current.ok_or_else(AppError::not_found)?;
    if current == "owner" && role != Role::Owner && owners(&state, auth.store.id).await? <= 1 {
        return Err(AppError::rule("يجب أن يبقى مالك واحد على الأقل."));
    }
    sqlx::query("UPDATE memberships SET role = $1 WHERE store_id = $2 AND user_id = $3")
        .bind(role.as_str())
        .bind(auth.store.id)
        .bind(user_id)
        .execute(&state.pool)
        .await?;
    crate::audit::record_now(
        &state,
        &auth,
        "team.role",
        "member",
        Some(user_id.to_string()),
        json!({ "from": current, "role": role.as_str() }),
    )
    .await?;
    team(State(state), auth).await
}

pub async fn remove_member(State(state): State<AppState>, auth: Auth, Path(user_id): Path<Uuid>) -> AppResult<Json<Value>> {
    auth.require(Role::Owner)?;
    if auth.store.managed {
        let members = core_members(&state, &auth).await?;
        let member = members
            .iter()
            .find(|m| m["userId"] == json!(user_id))
            .ok_or_else(AppError::not_found)?;
        if member["role"] == "owner" {
            return Err(AppError::rule("لا يمكن حذف مالك المتجر."));
        }
        core_team(&state, &auth, "team-remove", json!({ "id": user_id })).await?;
        crate::audit::record_now(
            &state,
            &auth,
            "team.remove",
            "member",
            Some(user_id.to_string()),
            json!({ "username": member["username"] }),
        )
        .await?;
        return Ok(Json(json!({ "ok": true })));
    }
    let current: Option<String> = sqlx::query_scalar("SELECT role FROM memberships WHERE store_id = $1 AND user_id = $2")
        .bind(auth.store.id)
        .bind(user_id)
        .fetch_optional(&state.pool)
        .await?;
    if current.as_deref() == Some("owner") && owners(&state, auth.store.id).await? <= 1 {
        return Err(AppError::rule("لا يمكن حذف المالك الوحيد."));
    }
    sqlx::query("DELETE FROM memberships WHERE store_id = $1 AND user_id = $2")
        .bind(auth.store.id)
        .bind(user_id)
        .execute(&state.pool)
        .await?;
    sqlx::query("DELETE FROM sessions WHERE store_id = $1 AND user_id = $2")
        .bind(auth.store.id)
        .bind(user_id)
        .execute(&state.pool)
        .await?;
    crate::audit::record_now(
        &state,
        &auth,
        "team.remove",
        "member",
        Some(user_id.to_string()),
        json!({ "role": current }),
    )
    .await?;
    Ok(Json(json!({ "ok": true })))
}
