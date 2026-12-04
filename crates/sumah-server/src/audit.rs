//! Activity log: who changed what, written in the same transaction as the change so
//! the log and the data can never disagree.

use crate::{
    api::PageQuery,
    auth::{Auth, Role},
    db::{self, Tx},
    error::AppResult,
    state::AppState,
};
use axum::{
    extract::{Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

pub async fn record(tx: &mut Tx, auth: &Auth, action: &str, entity: &str, entity_id: Option<String>, data: Value) -> AppResult<()> {
    sqlx::query("INSERT INTO audit_log (store_id, actor_id, actor_name, action, entity, entity_id, data) VALUES ($1,$2,$3,$4,$5,$6,$7)")
        .bind(auth.store.id)
        .bind(auth.user_id)
        .bind(auth.actor_name())
        .bind(action)
        .bind(entity)
        .bind(entity_id)
        .bind(data)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// Same as [`record`] for operations that don't hold a tenant transaction.
pub async fn record_now(
    state: &AppState,
    auth: &Auth,
    action: &str,
    entity: &str,
    entity_id: Option<String>,
    data: Value,
) -> AppResult<()> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    record(&mut tx, auth, action, entity, entity_id, data).await?;
    tx.commit().await?;
    Ok(())
}

#[derive(Deserialize)]
pub struct ActivityFilter {
    entity: Option<String>,
    #[serde(flatten)]
    page: PageQuery,
}

/// `GET /api/v1/admin/activity` — newest first, managers and owners only.
pub async fn list(State(state): State<AppState>, auth: Auth, Query(f): Query<ActivityFilter>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let entity = f.entity.filter(|e| !e.is_empty());
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows: Vec<(i64, Option<Uuid>, String, String, String, Option<String>, Value, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, actor_id, actor_name, action, entity, entity_id, data, created_at FROM audit_log
          WHERE store_id = $1 AND ($2::text IS NULL OR entity = $2) ORDER BY id DESC LIMIT $3 OFFSET $4",
    )
    .bind(auth.store.id)
    .bind(&entity)
    .bind(limit)
    .bind(offset)
    .fetch_all(&mut *tx)
    .await?;
    let total: i64 = sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE store_id = $1 AND ($2::text IS NULL OR entity = $2)")
        .bind(auth.store.id)
        .bind(&entity)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({
        "items": rows.into_iter().map(|r| json!({
            "id": r.0, "actorId": r.1, "actorName": r.2, "action": r.3, "entity": r.4, "entityId": r.5, "data": r.6, "createdAt": r.7,
        })).collect::<Vec<_>>(),
        "total": total,
    })))
}
