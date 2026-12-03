//! Creating a store with sane defaults: settings, delivery zones, a starter home layout.

use crate::{db, error::AppResult, state::AppState};
use serde_json::{json, Value};
use sumah_domain::iraq::GOVERNORATES;
use uuid::Uuid;

pub fn default_settings(name: &str, template: &str) -> Value {
    let (primary, accent) = match template {
        "kitchen" => ("#913F2C", "#F2B33D"),
        "electronics" => ("#012462", "#0271C6"),
        _ => ("#0B1220", "#049193"),
    };
    json!({
        "tagline": "", "description": "", "phone": "", "whatsapp": "", "email": "", "address": "", "logoUrl": null,
        "theme": { "primary": primary, "accent": accent, "background": "#F7F9FC", "foreground": "#0B1220", "radius": "md", "font": "tajawal" },
        "announcement": { "enabled": false, "text": "" },
        "acceptingOrders": true, "dailyOrderCap": null,
        "socials": { "instagram": "", "facebook": "", "tiktok": "" },
        "name": name
    })
}

pub fn starter_layout(name: &str) -> Value {
    json!({ "sections": [
        { "id": "hero", "type": "hero", "props": { "title": name, "subtitle": "تسوّق بسهولة واطلب بالدفع عند الاستلام", "image": "", "ctaLabel": "تسوّق الآن", "ctaHref": "/products", "align": "start" } },
        { "id": "cats", "type": "categories", "props": { "title": "الأقسام" } },
        { "id": "latest", "type": "products", "props": { "title": "وصل حديثاً", "source": "latest", "limit": 8 } },
        { "id": "why", "type": "features", "props": { "items": [
            { "icon": "cash", "title": "الدفع عند الاستلام", "text": "ادفع نقداً عند وصول طلبك" },
            { "icon": "truck", "title": "توصيل لكل المحافظات", "text": "نوصل لجميع محافظات العراق" },
            { "icon": "shield", "title": "منتجات أصلية", "text": "ضمان على جميع المنتجات" } ] } }
    ]})
}

#[allow(clippy::too_many_arguments)]
pub async fn create_store(
    state: &AppState,
    id: Uuid,
    organization_id: Option<Uuid>,
    slug: &str,
    hostname: &str,
    name: &str,
    currency: &str,
    managed: bool,
    template: &str,
) -> AppResult<()> {
    let mut tx = db::tenant_tx(&state.pool, id).await?;
    sqlx::query("INSERT INTO stores (id, organization_id, slug, hostname, name, status, currency, managed, settings) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)")
        .bind(id)
        .bind(organization_id)
        .bind(slug)
        .bind(hostname)
        .bind(name)
        .bind(if managed { "setup" } else { "active" })
        .bind(currency)
        .bind(managed)
        .bind(default_settings(name, template))
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO store_counters (store_id) VALUES ($1)")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let fee = if currency == "USD" { 300 } else { 5000 };
    for governorate in GOVERNORATES {
        let fee = if governorate == "بغداد" { fee } else { fee * 2 };
        sqlx::query("INSERT INTO delivery_zones (store_id, governorate, fee) VALUES ($1,$2,$3)")
            .bind(id)
            .bind(governorate)
            .bind(fee)
            .execute(&mut *tx)
            .await?;
    }
    let layout = starter_layout(name);
    sqlx::query("INSERT INTO storefront_layouts (store_id, draft, published, published_at, version) VALUES ($1,$2,$2,now(),1)")
        .bind(id)
        .bind(&layout)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO storefront_releases (store_id, version, layout) VALUES ($1,1,$2)")
        .bind(id)
        .bind(&layout)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn add_member(state: &AppState, store_id: Uuid, name: &str, username: &str, password: &str, role: &str) -> AppResult<Uuid> {
    let hash = crate::auth::hash_password(password)?;
    let (user_id,): (Uuid,) = sqlx::query_as("INSERT INTO users (username, name, password_hash) VALUES ($1,$2,$3) RETURNING id")
        .bind(username)
        .bind(name)
        .bind(hash)
        .fetch_one(&state.pool)
        .await?;
    sqlx::query("INSERT INTO memberships (store_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT (store_id, user_id) DO UPDATE SET role = EXCLUDED.role")
        .bind(store_id)
        .bind(user_id)
        .bind(role)
        .execute(&state.pool)
        .await?;
    Ok(user_id)
}
