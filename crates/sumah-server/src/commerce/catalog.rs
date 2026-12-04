//! Catalog: products with options and variants (SKUs), categories, and the read models
//! used by both the admin and the storefront.

use crate::{
    db::Tx,
    error::{AppError, AppResult},
    tenancy::Store,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sumah_domain::text::slugify;
use uuid::Uuid;

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct ProductOption {
    pub name: String,
    pub values: Vec<String>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VariantInput {
    pub id: Option<Uuid>,
    #[serde(default)]
    pub sku: String,
    #[serde(default)]
    pub option_values: Vec<String>,
    pub price: i64,
    #[serde(default)]
    pub compare_at_price: Option<i64>,
    #[serde(default)]
    pub cost: i64,
    #[serde(default = "default_threshold")]
    pub low_stock_threshold: i32,
    #[serde(default)]
    pub initial_stock: Option<i32>,
}

fn default_threshold() -> i32 {
    3
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProductInput {
    pub title: String,
    #[serde(default)]
    pub slug: Option<String>,
    #[serde(default)]
    pub description: String,
    pub status: String,
    #[serde(default)]
    pub category_id: Option<Uuid>,
    #[serde(default)]
    pub images: Vec<String>,
    #[serde(default)]
    pub options: Vec<ProductOption>,
    pub variants: Vec<VariantInput>,
}

fn validate(input: &ProductInput) -> AppResult<()> {
    let title = input.title.trim();
    if title.is_empty() || title.chars().count() > 160 {
        return Err(AppError::invalid("title", "اكتب اسم المنتج."));
    }
    if !["draft", "active", "archived"].contains(&input.status.as_str()) {
        return Err(AppError::invalid("status", "حالة المنتج غير صحيحة."));
    }
    if input.variants.is_empty() || input.variants.len() > 100 {
        return Err(AppError::invalid("variants", "أضف سعراً واحداً على الأقل."));
    }
    if input.images.len() > 12 || input.images.iter().any(|i| !i.starts_with('/') && !i.starts_with("https://")) {
        return Err(AppError::invalid("images", "الصور غير صالحة."));
    }
    if input.options.len() > 3 || input.options.iter().any(|o| o.name.trim().is_empty() || o.values.is_empty()) {
        return Err(AppError::invalid("options", "الخيارات غير مكتملة."));
    }
    for variant in &input.variants {
        if variant.price < 0 || variant.cost < 0 || variant.compare_at_price.is_some_and(|p| p < 0) || variant.low_stock_threshold < 0 {
            return Err(AppError::invalid("variants", "الأسعار والكميات يجب أن تكون أرقاماً موجبة."));
        }
        if variant.option_values.len() != input.options.len() {
            return Err(AppError::invalid("variants", "كل نوع يجب أن يحدد قيمة لكل خيار."));
        }
        if variant.initial_stock.is_some_and(|s| s < 0) {
            return Err(AppError::invalid("variants", "الكمية الابتدائية لا يمكن أن تكون سالبة."));
        }
    }
    Ok(())
}

async fn unique_slug(tx: &mut Tx, store_id: Uuid, wanted: &str, exclude: Option<Uuid>) -> AppResult<String> {
    let base = slugify(wanted);
    let mut candidate = base.clone();
    for n in 2..200 {
        let taken: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM products WHERE store_id = $1 AND slug = $2 AND ($3::uuid IS NULL OR id <> $3))",
        )
        .bind(store_id)
        .bind(&candidate)
        .bind(exclude)
        .fetch_one(&mut **tx)
        .await?;
        if !taken {
            return Ok(candidate);
        }
        candidate = format!("{base}-{n}");
    }
    Err(AppError::conflict("الرابط المختصر مستخدم."))
}

pub async fn save_product(tx: &mut Tx, store: &Store, id: Option<Uuid>, input: ProductInput, actor: &str) -> AppResult<Uuid> {
    validate(&input)?;
    if let Some(category) = input.category_id {
        let ok: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM categories WHERE id = $1 AND store_id = $2)")
            .bind(category)
            .bind(store.id)
            .fetch_one(&mut **tx)
            .await?;
        if !ok {
            return Err(AppError::invalid("categoryId", "القسم غير موجود."));
        }
    }
    let slug = unique_slug(
        tx,
        store.id,
        input.slug.as_deref().filter(|s| !s.trim().is_empty()).unwrap_or(&input.title),
        id,
    )
    .await?;
    let options = serde_json::to_value(&input.options).map_err(anyhow::Error::from)?;
    let product_id = match id {
        None => {
            if let Some(limit) = store.product_limit {
                // Serialise product creation per store so two requests can't both pass the limit.
                sqlx::query("SELECT 1 FROM stores WHERE id = $1 FOR UPDATE")
                    .bind(store.id)
                    .execute(&mut **tx)
                    .await?;
                let count: i64 = sqlx::query_scalar("SELECT count(*) FROM products WHERE store_id = $1 AND status <> 'archived'")
                    .bind(store.id)
                    .fetch_one(&mut **tx)
                    .await?;
                if count >= i64::from(limit) {
                    return Err(AppError::rule("وصلت إلى الحد الأعلى لعدد المنتجات في اشتراكك."));
                }
            }
            sqlx::query_scalar(
                "INSERT INTO products (store_id, category_id, title, slug, description, status, images, options) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
            )
            .bind(store.id)
            .bind(input.category_id)
            .bind(input.title.trim())
            .bind(&slug)
            .bind(input.description.trim())
            .bind(&input.status)
            .bind(json!(input.images))
            .bind(&options)
            .fetch_one(&mut **tx)
            .await?
        }
        Some(id) => {
            let updated = sqlx::query(
                "UPDATE products SET category_id = $1, title = $2, slug = $3, description = $4, status = $5, images = $6, options = $7, updated_at = now()
                  WHERE id = $8 AND store_id = $9",
            )
            .bind(input.category_id)
            .bind(input.title.trim())
            .bind(&slug)
            .bind(input.description.trim())
            .bind(&input.status)
            .bind(json!(input.images))
            .bind(&options)
            .bind(id)
            .bind(store.id)
            .execute(&mut **tx)
            .await?;
            if updated.rows_affected() == 0 {
                return Err(AppError::not_found());
            }
            id
        }
    };

    let existing: Vec<Uuid> = sqlx::query_scalar("SELECT id FROM variants WHERE product_id = $1 AND store_id = $2 AND NOT archived")
        .bind(product_id)
        .bind(store.id)
        .fetch_all(&mut **tx)
        .await?;
    let mut kept = Vec::new();
    for (position, variant) in input.variants.iter().enumerate() {
        let title = variant.option_values.join(" / ");
        match variant.id.filter(|v| existing.contains(v)) {
            Some(variant_id) => {
                sqlx::query(
                    "UPDATE variants SET sku = $1, title = $2, option_values = $3, price = $4, compare_at_price = $5, cost = $6,
                            low_stock_threshold = $7, position = $8 WHERE id = $9 AND store_id = $10",
                )
                .bind(variant.sku.trim())
                .bind(&title)
                .bind(json!(variant.option_values))
                .bind(variant.price)
                .bind(variant.compare_at_price)
                .bind(variant.cost)
                .bind(variant.low_stock_threshold)
                .bind(position as i32)
                .bind(variant_id)
                .bind(store.id)
                .execute(&mut **tx)
                .await?;
                kept.push(variant_id);
            }
            None => {
                let stock = variant.initial_stock.unwrap_or(0);
                let variant_id: Uuid = sqlx::query_scalar(
                    "INSERT INTO variants (store_id, product_id, sku, title, option_values, price, compare_at_price, cost, available, low_stock_threshold, position)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",
                )
                .bind(store.id)
                .bind(product_id)
                .bind(variant.sku.trim())
                .bind(&title)
                .bind(json!(variant.option_values))
                .bind(variant.price)
                .bind(variant.compare_at_price)
                .bind(variant.cost)
                .bind(stock)
                .bind(variant.low_stock_threshold)
                .bind(position as i32)
                .fetch_one(&mut **tx)
                .await?;
                if stock > 0 {
                    sqlx::query(
                        "INSERT INTO inventory_movements (store_id, variant_id, delta, reason, actor_name) VALUES ($1,$2,$3,'initial',$4)",
                    )
                    .bind(store.id)
                    .bind(variant_id)
                    .bind(stock)
                    .bind(actor)
                    .execute(&mut **tx)
                    .await?;
                }
                kept.push(variant_id);
            }
        }
    }
    let removed: Vec<Uuid> = existing.into_iter().filter(|v| !kept.contains(v)).collect();
    if !removed.is_empty() {
        // Variants with order history are archived; the rest are deleted.
        sqlx::query("UPDATE variants SET archived = true WHERE store_id = $1 AND id = ANY($2) AND EXISTS (SELECT 1 FROM order_lines l WHERE l.variant_id = variants.id)")
            .bind(store.id)
            .bind(&removed)
            .execute(&mut **tx)
            .await?;
        sqlx::query("DELETE FROM variants WHERE store_id = $1 AND id = ANY($2) AND NOT archived")
            .bind(store.id)
            .bind(&removed)
            .execute(&mut **tx)
            .await?;
    }
    Ok(product_id)
}

#[derive(sqlx::FromRow)]
struct ProductRow {
    id: Uuid,
    title: String,
    slug: String,
    description: String,
    status: String,
    category_id: Option<Uuid>,
    images: Value,
    options: Value,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(sqlx::FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VariantRow {
    pub id: Uuid,
    pub sku: String,
    pub title: String,
    pub option_values: Value,
    pub price: i64,
    pub compare_at_price: Option<i64>,
    pub cost: i64,
    pub available: i32,
    pub low_stock_threshold: i32,
    pub position: i32,
}

pub async fn variants_of(tx: &mut Tx, store_id: Uuid, product_id: Uuid) -> AppResult<Vec<VariantRow>> {
    Ok(sqlx::query_as(
        "SELECT id, sku, title, option_values, price, compare_at_price, cost, available, low_stock_threshold, position
           FROM variants WHERE product_id = $1 AND store_id = $2 AND NOT archived ORDER BY position",
    )
    .bind(product_id)
    .bind(store_id)
    .fetch_all(&mut **tx)
    .await?)
}

pub async fn load_product(tx: &mut Tx, store: &Store, id: Uuid) -> AppResult<Value> {
    let row: ProductRow = sqlx::query_as(
        "SELECT id, title, slug, description, status, category_id, images, options, created_at, updated_at FROM products WHERE id = $1 AND store_id = $2",
    )
    .bind(id)
    .bind(store.id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(AppError::not_found)?;
    let variants = variants_of(tx, store.id, id).await?;
    Ok(json!({
        "id": row.id, "title": row.title, "slug": row.slug, "description": row.description, "status": row.status,
        "categoryId": row.category_id, "images": row.images, "options": row.options, "variants": variants,
        "currency": store.currency.code(), "createdAt": row.created_at, "updatedAt": row.updated_at,
    }))
}

#[derive(sqlx::FromRow, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProductCard {
    pub id: Uuid,
    pub title: String,
    pub slug: String,
    pub status: String,
    pub category_id: Option<Uuid>,
    pub category_name: Option<String>,
    pub image: Option<String>,
    pub price_min: i64,
    pub price_max: i64,
    pub compare_at: Option<i64>,
    pub variant_count: i64,
    pub total_stock: i64,
}

pub const CARD_SELECT: &str = "SELECT p.id, p.title, p.slug, p.status, p.category_id, c.name AS category_name, p.images->>0 AS image,
       coalesce(min(v.price),0)::bigint AS price_min, coalesce(max(v.price),0)::bigint AS price_max,
       max(v.compare_at_price)::bigint AS compare_at, count(v.id) AS variant_count, coalesce(sum(v.available),0)::bigint AS total_stock
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN variants v ON v.product_id = p.id AND NOT v.archived";

pub const CARD_GROUP: &str = " GROUP BY p.id, c.name";
