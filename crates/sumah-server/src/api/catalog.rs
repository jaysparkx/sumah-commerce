use super::{Page, PageQuery};
use crate::{
    audit,
    auth::{Auth, Role},
    commerce::catalog::{self, ProductCard, ProductInput, CARD_GROUP, CARD_SELECT},
    db,
    error::{AppError, AppResult},
    state::AppState,
};
use axum::{
    extract::{Multipart, Path, Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sumah_domain::text::slugify;
use uuid::Uuid;

// ---------- categories ----------

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    id: Uuid,
    name: String,
    slug: String,
    position: i32,
    hidden: bool,
    image: Option<String>,
    product_count: i64,
}

const CATEGORY_SELECT: &str = "SELECT c.id, c.name, c.slug, c.position, c.hidden, c.image,
   (SELECT count(*) FROM products p WHERE p.category_id = c.id AND p.status <> 'archived') AS product_count
   FROM categories c WHERE c.store_id = $1";

pub async fn categories(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Vec<Category>>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows = sqlx::query_as(&format!("{CATEGORY_SELECT} ORDER BY c.position, c.name"))
        .bind(auth.store.id)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
pub struct CategoryInput {
    name: Option<String>,
    slug: Option<String>,
    hidden: Option<bool>,
    image: Option<String>,
}

async fn category_by_id(tx: &mut db::Tx, store_id: Uuid, id: Uuid) -> AppResult<Category> {
    sqlx::query_as(&format!("{CATEGORY_SELECT} AND c.id = $2"))
        .bind(store_id)
        .bind(id)
        .fetch_optional(&mut **tx)
        .await?
        .ok_or_else(AppError::not_found)
}

pub async fn create_category(State(state): State<AppState>, auth: Auth, Json(input): Json<CategoryInput>) -> AppResult<Json<Category>> {
    auth.require(Role::Manager)?;
    let name = input
        .name
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty() && n.chars().count() <= 80)
        .ok_or_else(|| AppError::invalid("name", "اكتب اسم القسم."))?;
    let slug = slugify(input.slug.as_deref().filter(|s| !s.is_empty()).unwrap_or(name));
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO categories (store_id, name, slug, hidden, image, position)
         VALUES ($1,$2,$3,$4,$5,(SELECT coalesce(max(position),0)+1 FROM categories WHERE store_id = $1)) RETURNING id",
    )
    .bind(auth.store.id)
    .bind(name)
    .bind(slug)
    .bind(input.hidden.unwrap_or(false))
    .bind(input.image.filter(|i| !i.is_empty()))
    .fetch_one(&mut *tx)
    .await?;
    let category = category_by_id(&mut tx, auth.store.id, id).await?;
    audit::record(
        &mut tx,
        &auth,
        "category.create",
        "category",
        Some(id.to_string()),
        json!({ "name": name }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(category))
}

pub async fn update_category(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<CategoryInput>,
) -> AppResult<Json<Category>> {
    auth.require(Role::Manager)?;
    let name = input.name.as_deref().map(str::trim);
    if name.is_some_and(|n| n.is_empty() || n.chars().count() > 80) {
        return Err(AppError::invalid("name", "اكتب اسم القسم."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let updated = sqlx::query(
        "UPDATE categories SET name = coalesce($1, name), slug = coalesce($2, slug), hidden = coalesce($3, hidden),
                image = CASE WHEN $4::text IS NULL THEN image WHEN $4 = '' THEN NULL ELSE $4 END
          WHERE id = $5 AND store_id = $6",
    )
    .bind(name)
    .bind(input.slug.as_deref().filter(|s| !s.is_empty()).map(slugify))
    .bind(input.hidden)
    .bind(input.image)
    .bind(id)
    .bind(auth.store.id)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(AppError::not_found());
    }
    let category = category_by_id(&mut tx, auth.store.id, id).await?;
    audit::record(
        &mut tx,
        &auth,
        "category.update",
        "category",
        Some(id.to_string()),
        json!({ "name": category.name, "hidden": category.hidden }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(category))
}

pub async fn delete_category(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let name: Option<String> = sqlx::query_scalar("DELETE FROM categories WHERE id = $1 AND store_id = $2 RETURNING name")
        .bind(id)
        .bind(auth.store.id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(name) = name {
        audit::record(
            &mut tx,
            &auth,
            "category.delete",
            "category",
            Some(id.to_string()),
            json!({ "name": name }),
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct Reorder {
    ids: Vec<Uuid>,
}

pub async fn reorder_categories(State(state): State<AppState>, auth: Auth, Json(input): Json<Reorder>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    for (position, id) in input.ids.iter().enumerate() {
        sqlx::query("UPDATE categories SET position = $1 WHERE id = $2 AND store_id = $3")
            .bind(position as i32)
            .bind(id)
            .bind(auth.store.id)
            .execute(&mut *tx)
            .await?;
    }
    audit::record(
        &mut tx,
        &auth,
        "category.reorder",
        "category",
        None,
        json!({ "count": input.ids.len() }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- products ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductFilter {
    q: Option<String>,
    category_id: Option<Uuid>,
    status: Option<String>,
    #[serde(flatten)]
    page: PageQuery,
}

const PRODUCT_FILTER: &str = " WHERE p.store_id = $1 AND ($2::text IS NULL OR p.title ILIKE '%' || $2 || '%')
   AND ($3::uuid IS NULL OR p.category_id = $3) AND (($4::text IS NULL AND p.status <> 'archived') OR p.status = $4)";

pub async fn products(State(state): State<AppState>, auth: Auth, Query(f): Query<ProductFilter>) -> AppResult<Json<Value>> {
    let q = f.q.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
    let status = f.status.filter(|s| ["draft", "active", "archived"].contains(&s.as_str()));
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let items: Vec<ProductCard> = sqlx::query_as(&format!(
        "{CARD_SELECT}{PRODUCT_FILTER}{CARD_GROUP} ORDER BY p.created_at DESC LIMIT $5 OFFSET $6"
    ))
    .bind(auth.store.id)
    .bind(&q)
    .bind(f.category_id)
    .bind(&status)
    .bind(limit)
    .bind(offset)
    .fetch_all(&mut *tx)
    .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*) FROM products p{PRODUCT_FILTER}"))
        .bind(auth.store.id)
        .bind(&q)
        .bind(f.category_id)
        .bind(&status)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    let currency = auth.store.currency.code();
    let items: Vec<Value> = items
        .into_iter()
        .map(|p| {
            let mut v = serde_json::to_value(p).unwrap_or_default();
            v["currency"] = json!(currency);
            v
        })
        .collect();
    Ok(Json(json!(Page { items, total })))
}

pub async fn product(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let product = catalog::load_product(&mut tx, &auth.store, id).await?;
    tx.commit().await?;
    Ok(Json(product))
}

pub async fn create_product(State(state): State<AppState>, auth: Auth, Json(input): Json<ProductInput>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let id = catalog::save_product(&mut tx, &auth.store, None, input, &auth.actor_name()).await?;
    let product = catalog::load_product(&mut tx, &auth.store, id).await?;
    audit::record(
        &mut tx,
        &auth,
        "product.create",
        "product",
        Some(id.to_string()),
        json!({ "title": product["title"] }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(product))
}

pub async fn update_product(
    State(state): State<AppState>,
    auth: Auth,
    Path(id): Path<Uuid>,
    Json(input): Json<ProductInput>,
) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let before = catalog::load_product(&mut tx, &auth.store, id).await?;
    catalog::save_product(&mut tx, &auth.store, Some(id), input, &auth.actor_name()).await?;
    let product = catalog::load_product(&mut tx, &auth.store, id).await?;
    // Keep a compact before/after of the fields merchants care about (prices, status, title).
    let prices = |p: &Value| {
        p["variants"].as_array().map(|vs| {
            vs.iter()
                .map(|v| json!({ "id": v["id"], "title": v["title"], "price": v["price"], "cost": v["cost"] }))
                .collect::<Vec<_>>()
        })
    };
    audit::record(
        &mut tx,
        &auth,
        "product.update",
        "product",
        Some(id.to_string()),
        json!({ "title": product["title"], "status": [before["status"], product["status"]], "pricesBefore": prices(&before), "pricesAfter": prices(&product) }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(product))
}

pub async fn archive_product(State(state): State<AppState>, auth: Auth, Path(id): Path<Uuid>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let title: Option<String> =
        sqlx::query_scalar("UPDATE products SET status = 'archived', updated_at = now() WHERE id = $1 AND store_id = $2 RETURNING title")
            .bind(id)
            .bind(auth.store.id)
            .fetch_optional(&mut *tx)
            .await?;
    if let Some(title) = title {
        audit::record(
            &mut tx,
            &auth,
            "product.archive",
            "product",
            Some(id.to_string()),
            json!({ "title": title }),
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- inventory ----------

#[derive(Deserialize)]
pub struct InventoryFilter {
    q: Option<String>,
    low: Option<String>,
    #[serde(flatten)]
    page: PageQuery,
}

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct InventoryItem {
    variant_id: Uuid,
    product_id: Uuid,
    product_title: String,
    variant_title: String,
    sku: String,
    available: i32,
    low_stock_threshold: i32,
    cost: i64,
    image: Option<String>,
}

const INVENTORY_SELECT: &str = "SELECT v.id AS variant_id, p.id AS product_id, p.title AS product_title, v.title AS variant_title, v.sku,
   v.available, v.low_stock_threshold, v.cost, p.images->>0 AS image
   FROM variants v JOIN products p ON p.id = v.product_id";
const INVENTORY_FILTER: &str = " WHERE v.store_id = $1 AND NOT v.archived AND p.status <> 'archived'
   AND ($2::text IS NULL OR p.title ILIKE '%' || $2 || '%' OR v.sku ILIKE '%' || $2 || '%')
   AND (NOT $3 OR v.available <= v.low_stock_threshold)";

pub async fn inventory(State(state): State<AppState>, auth: Auth, Query(f): Query<InventoryFilter>) -> AppResult<Json<Value>> {
    let q = f.q.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
    let low = matches!(f.low.as_deref(), Some("1" | "true"));
    let (limit, offset) = f.page.limits();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let items: Vec<InventoryItem> = sqlx::query_as(&format!(
        "{INVENTORY_SELECT}{INVENTORY_FILTER} ORDER BY v.available ASC, p.title LIMIT $4 OFFSET $5"
    ))
    .bind(auth.store.id)
    .bind(&q)
    .bind(low)
    .bind(limit)
    .bind(offset)
    .fetch_all(&mut *tx)
    .await?;
    let total: i64 = sqlx::query_scalar(&format!(
        "SELECT count(*) FROM variants v JOIN products p ON p.id = v.product_id{INVENTORY_FILTER}"
    ))
    .bind(auth.store.id)
    .bind(&q)
    .bind(low)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!(Page { items, total })))
}

#[derive(Deserialize)]
pub struct AdjustInput {
    delta: i32,
    reason: String,
}

pub async fn adjust(
    State(state): State<AppState>,
    auth: Auth,
    Path(variant_id): Path<Uuid>,
    Json(input): Json<AdjustInput>,
) -> AppResult<Json<InventoryItem>> {
    auth.require(Role::Manager)?;
    if input.delta == 0 || input.delta.abs() > 1_000_000 {
        return Err(AppError::invalid("delta", "اكتب كمية صحيحة."));
    }
    if !["restock", "correction", "damage", "return"].contains(&input.reason.as_str()) {
        return Err(AppError::invalid("reason", "اختر سبب التعديل."));
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let updated = sqlx::query("UPDATE variants SET available = available + $1 WHERE id = $2 AND store_id = $3 AND available + $1 >= 0")
        .bind(input.delta)
        .bind(variant_id)
        .bind(auth.store.id)
        .execute(&mut *tx)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(AppError::conflict("لا يمكن أن يصبح المخزون أقل من صفر."));
    }
    sqlx::query("INSERT INTO inventory_movements (store_id, variant_id, delta, reason, actor_name) VALUES ($1,$2,$3,$4,$5)")
        .bind(auth.store.id)
        .bind(variant_id)
        .bind(input.delta)
        .bind(&input.reason)
        .bind(auth.actor_name())
        .execute(&mut *tx)
        .await?;
    let item: InventoryItem = sqlx::query_as(&format!("{INVENTORY_SELECT} WHERE v.id = $1 AND v.store_id = $2"))
        .bind(variant_id)
        .bind(auth.store.id)
        .fetch_one(&mut *tx)
        .await?;
    audit::record(
        &mut tx,
        &auth,
        "inventory.adjust",
        "variant",
        Some(variant_id.to_string()),
        json!({ "product": item.product_title, "variant": item.variant_title, "delta": input.delta, "reason": input.reason, "available": item.available }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(item))
}

#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Movement {
    id: Uuid,
    delta: i32,
    reason: String,
    order_number: Option<i64>,
    actor_name: String,
    created_at: DateTime<Utc>,
}

pub async fn movements(State(state): State<AppState>, auth: Auth, Path(variant_id): Path<Uuid>) -> AppResult<Json<Vec<Movement>>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows = sqlx::query_as(
        "SELECT m.id, m.delta, m.reason, o.number AS order_number, m.actor_name, m.created_at FROM inventory_movements m
           LEFT JOIN orders o ON o.id = m.order_id WHERE m.variant_id = $1 AND m.store_id = $2 ORDER BY m.created_at DESC LIMIT 200",
    )
    .bind(variant_id)
    .bind(auth.store.id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

// ---------- media ----------

const MAX_UPLOAD: usize = 5 * 1024 * 1024;

pub async fn upload(State(state): State<AppState>, auth: Auth, mut multipart: Multipart) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| AppError::invalid("file", "تعذّر قراءة الملف."))?
    {
        if field.name() != Some("file") {
            continue;
        }
        let bytes = field.bytes().await.map_err(|_| AppError::invalid("file", "تعذّر قراءة الملف."))?;
        if bytes.len() > MAX_UPLOAD {
            return Err(AppError::invalid("file", "الحد الأقصى لحجم الصورة 5 ميغابايت."));
        }
        // Trust the bytes, not the declared type.
        let (ext, content_type) = match bytes.get(..12) {
            Some([0x89, b'P', b'N', b'G', ..]) => ("png", "image/png"),
            Some([0xFF, 0xD8, 0xFF, ..]) => ("jpg", "image/jpeg"),
            Some([b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P']) => ("webp", "image/webp"),
            _ => return Err(AppError::invalid("file", "الصيغ المسموحة: PNG أو JPG أو WEBP.")),
        };
        let id = Uuid::new_v4();
        let file_name = format!("{id}.{ext}");
        let dir = state.config.media_dir.join(auth.store.id.to_string());
        tokio::fs::create_dir_all(&dir).await.map_err(anyhow::Error::from)?;
        tokio::fs::write(dir.join(&file_name), &bytes).await.map_err(anyhow::Error::from)?;
        let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
        sqlx::query("INSERT INTO media (id, store_id, file_name, content_type, bytes) VALUES ($1,$2,$3,$4,$5)")
            .bind(id)
            .bind(auth.store.id)
            .bind(&file_name)
            .bind(content_type)
            .bind(bytes.len() as i32)
            .execute(&mut *tx)
            .await?;
        audit::record(
            &mut tx,
            &auth,
            "media.upload",
            "media",
            Some(id.to_string()),
            json!({ "bytes": bytes.len(), "type": content_type }),
        )
        .await?;
        tx.commit().await?;
        return Ok(Json(json!({ "id": id, "url": format!("/media/{file_name}") })));
    }
    Err(AppError::invalid("file", "اختر صورة."))
}

pub async fn media(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Value>> {
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let rows: Vec<(Uuid, String, DateTime<Utc>)> =
        sqlx::query_as("SELECT id, file_name, created_at FROM media WHERE store_id = $1 ORDER BY created_at DESC LIMIT 300")
            .bind(auth.store.id)
            .fetch_all(&mut *tx)
            .await?;
    tx.commit().await?;
    Ok(Json(json!(rows
        .into_iter()
        .map(|(id, file, at)| json!({ "id": id, "url": format!("/media/{file}"), "createdAt": at }))
        .collect::<Vec<_>>())))
}
