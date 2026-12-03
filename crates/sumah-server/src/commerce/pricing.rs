//! Server-side quoting: loads variants, promotions and the delivery fee, then delegates
//! the arithmetic to `sumah_domain::pricing`.

use crate::{
    db::Tx,
    error::{AppError, AppResult},
    tenancy::Store,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use sumah_domain::pricing::{price_cart, PricedLine, PromoKind, PromoScope, Promotion};
use uuid::Uuid;

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LineInput {
    pub variant_id: Uuid,
    pub quantity: i64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct QuoteLine {
    pub variant_id: Uuid,
    pub product_id: Uuid,
    #[serde(skip)]
    pub category_id: Option<Uuid>,
    pub product_title: String,
    pub variant_title: String,
    #[serde(skip)]
    pub sku: String,
    pub image: Option<String>,
    pub unit_price: i64,
    #[serde(skip)]
    pub unit_cost: i64,
    pub quantity: i64,
    pub line_total: i64,
    pub available: i32,
    pub ok: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct PromoResult {
    pub code: String,
    pub applied: bool,
    pub message: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub currency: &'static str,
    pub lines: Vec<QuoteLine>,
    pub subtotal: i64,
    pub discount: i64,
    pub delivery_fee: i64,
    pub total: i64,
    pub promo: Option<PromoResult>,
    pub accepting_orders: bool,
    #[serde(skip)]
    pub promotion_id: Option<Uuid>,
}

impl Quote {
    pub fn all_available(&self) -> bool {
        !self.lines.is_empty() && self.lines.iter().all(|l| l.ok)
    }
}

#[derive(sqlx::FromRow)]
struct VariantRow {
    id: Uuid,
    product_id: Uuid,
    category_id: Option<Uuid>,
    product_title: String,
    variant_title: String,
    sku: String,
    images: serde_json::Value,
    price: i64,
    cost: i64,
    available: i32,
}

#[derive(sqlx::FromRow)]
struct PromoRow {
    id: Uuid,
    code: Option<String>,
    kind: String,
    value: i64,
    scope: String,
    target_id: Option<Uuid>,
    min_subtotal: i64,
}

impl From<&PromoRow> for Promotion {
    fn from(row: &PromoRow) -> Self {
        Promotion {
            id: row.id.to_string(),
            code: row.code.clone(),
            kind: if row.kind == "percent" {
                PromoKind::Percent
            } else {
                PromoKind::Fixed
            },
            value: row.value,
            scope: match (row.scope.as_str(), row.target_id) {
                ("category", Some(id)) => PromoScope::Category(id.to_string()),
                ("product", Some(id)) => PromoScope::Product(id.to_string()),
                _ => PromoScope::All,
            },
            min_subtotal: row.min_subtotal,
        }
    }
}

/// Merge duplicate variant lines and validate quantities.
pub fn normalize_lines(lines: &[LineInput]) -> AppResult<Vec<LineInput>> {
    if lines.is_empty() || lines.len() > 50 {
        return Err(AppError::invalid("lines", "أضف منتجاً واحداً على الأقل."));
    }
    let mut merged: Vec<LineInput> = Vec::new();
    for line in lines {
        if !(1..=100).contains(&line.quantity) {
            return Err(AppError::invalid("lines", "الكمية يجب أن تكون بين 1 و 100."));
        }
        match merged.iter_mut().find(|l| l.variant_id == line.variant_id) {
            Some(existing) => existing.quantity += line.quantity,
            None => merged.push(line.clone()),
        }
    }
    merged.sort_by_key(|l| l.variant_id); // stable lock order avoids deadlocks
    Ok(merged)
}

/// `lock = true` takes row locks on the variants (used inside checkout).
pub async fn quote(
    tx: &mut Tx,
    store: &Store,
    lines: &[LineInput],
    promo_code: Option<&str>,
    governorate: Option<&str>,
    delivery_override: Option<i64>,
    lock: bool,
) -> AppResult<Quote> {
    let lines = normalize_lines(lines)?;
    let ids: Vec<Uuid> = lines.iter().map(|l| l.variant_id).collect();
    let sql = format!(
        "SELECT v.id, v.product_id, p.category_id, p.title AS product_title, v.title AS variant_title, v.sku, p.images,
                v.price, v.cost, v.available
           FROM variants v JOIN products p ON p.id = v.product_id
          WHERE v.store_id = $1 AND v.id = ANY($2) AND NOT v.archived AND p.status = 'active'
          ORDER BY v.id {}",
        if lock { "FOR UPDATE OF v" } else { "" }
    );
    let rows: Vec<VariantRow> = sqlx::query_as(&sql).bind(store.id).bind(&ids).fetch_all(&mut **tx).await?;
    let by_id: HashMap<Uuid, VariantRow> = rows.into_iter().map(|r| (r.id, r)).collect();

    let mut quote_lines = Vec::with_capacity(lines.len());
    for line in &lines {
        let row = by_id
            .get(&line.variant_id)
            .ok_or_else(|| AppError::conflict("أحد المنتجات لم يعد متوفراً. حدّث السلة."))?;
        quote_lines.push(QuoteLine {
            variant_id: row.id,
            product_id: row.product_id,
            category_id: row.category_id,
            product_title: row.product_title.clone(),
            variant_title: row.variant_title.clone(),
            sku: row.sku.clone(),
            image: row.images.get(0).and_then(|v| v.as_str()).map(String::from),
            unit_price: row.price,
            unit_cost: row.cost,
            quantity: line.quantity,
            line_total: row.price.saturating_mul(line.quantity),
            available: row.available,
            ok: i64::from(row.available) >= line.quantity,
        });
    }

    let promos: Vec<PromoRow> = sqlx::query_as(
        "SELECT id, code, kind, value, scope, target_id, min_subtotal FROM promotions
          WHERE store_id = $1 AND active AND (starts_at IS NULL OR starts_at <= $2) AND (ends_at IS NULL OR ends_at >= $2)
            AND (usage_limit IS NULL OR usage_count < usage_limit)
            AND (code IS NULL OR upper(code) = upper($3))",
    )
    .bind(store.id)
    .bind(Utc::now())
    .bind(promo_code.unwrap_or(""))
    .fetch_all(&mut **tx)
    .await?;
    let automatic: Vec<Promotion> = promos.iter().filter(|p| p.code.is_none()).map(Into::into).collect();
    let coded: Option<Promotion> = promos.iter().find(|p| p.code.is_some()).map(Into::into);

    let delivery_fee = match (delivery_override, governorate) {
        (Some(fee), _) => fee.max(0),
        (None, Some(gov)) => {
            sqlx::query_scalar::<_, i64>("SELECT fee FROM delivery_zones WHERE store_id = $1 AND governorate = $2 AND active")
                .bind(store.id)
                .bind(gov)
                .fetch_optional(&mut **tx)
                .await?
                .unwrap_or(0)
        }
        (None, None) => 0,
    };

    let priced: Vec<PricedLine> = quote_lines
        .iter()
        .map(|l| PricedLine {
            product_id: l.product_id.to_string(),
            category_id: l.category_id.map(|c| c.to_string()),
            unit_price: l.unit_price,
            quantity: l.quantity,
        })
        .collect();
    let totals = price_cart(&priced, &automatic, coded.as_ref(), delivery_fee);
    let promotion_id = totals.promotion_id.as_deref().and_then(|id| Uuid::parse_str(id).ok());

    let promo = promo_code.filter(|c| !c.trim().is_empty()).map(|code| {
        let applied = coded
            .as_ref()
            .is_some_and(|p| Some(p.id.as_str()) == totals.promotion_id.as_deref());
        let message = match (&coded, applied) {
            (None, _) => "رمز الخصم غير صالح أو منتهي.".to_string(),
            (Some(_), true) => "تم تطبيق الخصم.".to_string(),
            (Some(p), false) if p.discount_for(&priced) == 0 => "الرمز لا ينطبق على منتجات السلة.".to_string(),
            (Some(_), false) => "يوجد عرض تلقائي أفضل مطبّق على السلة.".to_string(),
        };
        PromoResult {
            code: code.trim().to_uppercase(),
            applied,
            message,
        }
    });

    Ok(Quote {
        currency: store.currency.code(),
        lines: quote_lines,
        subtotal: totals.subtotal,
        discount: totals.discount,
        delivery_fee: totals.delivery_fee,
        total: totals.total,
        promo,
        accepting_orders: store.accepting_orders(),
        promotion_id,
    })
}
