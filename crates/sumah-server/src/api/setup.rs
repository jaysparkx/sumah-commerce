//! Store settings and the Studio (home page layout drafts, publishing, history).

use crate::design;
use crate::{
    auth::{Auth, Role},
    db,
    error::{AppError, AppResult},
    state::AppState,
};
use axum::{extract::State, Json};
use serde::Deserialize;
use serde_json::{json, Value};

fn is_hex_color(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|s| s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit()))
}

fn clean_text(value: &Value, max: usize) -> Value {
    json!(value.as_str().unwrap_or_default().trim().chars().take(max).collect::<String>())
}

fn sanitize_settings(input: &Value) -> AppResult<Value> {
    let theme = &input["theme"];
    for key in ["primary", "accent", "background", "foreground"] {
        if !is_hex_color(&theme[key]) {
            return Err(AppError::invalid("theme", "الألوان يجب أن تكون بصيغة #RRGGBB."));
        }
    }
    let radius = theme["radius"]
        .as_str()
        .filter(|r| ["none", "sm", "md", "lg"].contains(r))
        .unwrap_or("md");
    let font = theme["font"]
        .as_str()
        .filter(|f| ["tajawal", "ibm-plex", "cairo"].contains(f))
        .unwrap_or("tajawal");
    let cap = match &input["dailyOrderCap"] {
        Value::Null => Value::Null,
        v => match v.as_i64() {
            Some(n) if (1..=100_000).contains(&n) => json!(n),
            _ => return Err(AppError::invalid("dailyOrderCap", "الحد اليومي يجب أن يكون رقماً موجباً.")),
        },
    };
    let logo = input["logoUrl"]
        .as_str()
        .filter(|l| l.starts_with("/media/"))
        .map(Value::from)
        .unwrap_or(Value::Null);
    let name = input["name"].as_str().unwrap_or_default().trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err(AppError::invalid("name", "اكتب اسم المتجر."));
    }
    Ok(json!({
        "name": name, "tagline": clean_text(&input["tagline"], 160), "description": clean_text(&input["description"], 1000),
        "phone": clean_text(&input["phone"], 30), "whatsapp": clean_text(&input["whatsapp"], 30), "email": clean_text(&input["email"], 120),
        "address": clean_text(&input["address"], 300), "logoUrl": logo,
        "theme": { "primary": theme["primary"], "accent": theme["accent"], "background": theme["background"], "foreground": theme["foreground"], "radius": radius, "font": font },
        "announcement": { "enabled": input["announcement"]["enabled"].as_bool().unwrap_or(false), "text": clean_text(&input["announcement"]["text"], 200) },
        "acceptingOrders": input["acceptingOrders"].as_bool().unwrap_or(true), "dailyOrderCap": cap,
        "eway": { "enabled": input["eway"]["enabled"].as_bool().unwrap_or(false) },
        "socials": { "instagram": clean_text(&input["socials"]["instagram"], 200), "facebook": clean_text(&input["socials"]["facebook"], 200), "tiktok": clean_text(&input["socials"]["tiktok"], 200) },
    }))
}

pub fn settings_json(name: &str, currency: &str, settings: &Value) -> Value {
    let mut out = settings.clone();
    out["name"] = json!(name);
    out["currency"] = json!(currency);
    out
}

pub async fn get_settings(auth: Auth) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    Ok(Json(settings_json(
        &auth.store.name,
        auth.store.currency.code(),
        &auth.store.settings,
    )))
}

pub async fn put_settings(State(state): State<AppState>, auth: Auth, Json(input): Json<Value>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut settings = sanitize_settings(&input)?;
    // The storefront design is owned by the Studio (written on publish); keep it.
    if auth.store.settings["design"].is_object() {
        settings["design"] = auth.store.settings["design"].clone();
    }
    let name = settings["name"].as_str().unwrap_or_default().to_string();
    let mut currency = auth.store.currency.code().to_string();
    if let Some(wanted) = input["currency"].as_str().filter(|c| *c != currency) {
        if !["IQD", "USD"].contains(&wanted) {
            return Err(AppError::invalid("currency", "العملة غير مدعومة."));
        }
        let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
        let has_history: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM orders WHERE store_id = $1) OR EXISTS(SELECT 1 FROM variants WHERE store_id = $1)",
        )
        .bind(auth.store.id)
        .fetch_one(&mut *tx)
        .await?;
        tx.commit().await?;
        if has_history {
            return Err(AppError::rule("لا يمكن تغيير العملة بعد إضافة منتجات أو طلبات."));
        }
        currency = wanted.to_string();
    }
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    sqlx::query("UPDATE stores SET name = $1, settings = $2, currency = $3 WHERE id = $4")
        .bind(&name)
        .bind(&settings)
        .bind(&currency)
        .bind(auth.store.id)
        .execute(&mut *tx)
        .await?;
    // Record which top-level settings changed, with their new values.
    let before = settings_json(&auth.store.name, auth.store.currency.code(), &auth.store.settings);
    let after = settings_json(&name, &currency, &settings);
    let changed: serde_json::Map<String, Value> = after
        .as_object()
        .map(|a| {
            a.iter()
                .filter(|(k, v)| before.get(k.as_str()) != Some(v))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect()
        })
        .unwrap_or_default();
    crate::audit::record(&mut tx, &auth, "settings.update", "settings", None, Value::Object(changed)).await?;
    tx.commit().await?;
    state.stores.invalidate(&auth.store.hostname);
    Ok(Json(settings_json(&name, &currency, &settings)))
}

/// Validates a Studio layout: a whitelisted theme plus known section types/variants with
/// whitelisted styles and bounded plain-data props.
#[cfg(test)]
pub fn validate_layout(layout: &Value) -> AppResult<Value> {
    validate_layout_with(layout, &Value::Null)
}

pub fn validate_layout_with(layout: &Value, base_theme: &Value) -> AppResult<Value> {
    let sections = layout["sections"]
        .as_array()
        .ok_or_else(|| AppError::invalid("layout", "تصميم غير صالح."))?;
    if sections.len() > 40 {
        return Err(AppError::invalid("layout", "الحد الأقصى 40 قسماً في الصفحة."));
    }
    let mut out = Vec::with_capacity(sections.len());
    for section in sections {
        let kind = section["type"].as_str().unwrap_or_default();
        let variants = design::section_variants(kind).ok_or_else(|| AppError::invalid("layout", "نوع قسم غير معروف."))?;
        let id = section["id"]
            .as_str()
            .filter(|i| !i.is_empty() && i.len() <= 64)
            .ok_or_else(|| AppError::invalid("layout", "معرّف القسم مفقود."))?;
        let variant = section["variant"].as_str().filter(|v| variants.contains(v)).unwrap_or(variants[0]);
        let props = section["props"].clone();
        if !props.is_object() || props.to_string().len() > 20_000 {
            return Err(AppError::invalid("layout", "محتوى القسم كبير جداً."));
        }
        out.push(json!({ "id": id, "type": kind, "variant": variant, "style": design::sanitize_style(&section["style"]), "props": props }));
    }
    let theme = design::sanitize_theme(&layout["theme"], base_theme);
    Ok(json!({ "theme": theme, "sections": out }))
}

/// Draft as stored, with a theme filled in from the published design when it has none yet.
fn complete_draft(draft: Value, settings: &Value) -> Value {
    if draft["theme"].is_object() {
        return draft;
    }
    let mut draft = draft;
    draft["theme"] = design::published(settings);
    draft
}

async fn studio_state(tx: &mut db::Tx, store_id: uuid::Uuid, settings: &Value) -> AppResult<Value> {
    let (draft, published, version, published_at): (Value, Option<Value>, i32, Option<chrono::DateTime<chrono::Utc>>) =
        sqlx::query_as("SELECT draft, published, version, published_at FROM storefront_layouts WHERE store_id = $1")
            .bind(store_id)
            .fetch_one(&mut **tx)
            .await?;
    let history: Vec<(i32, chrono::DateTime<chrono::Utc>)> =
        sqlx::query_as("SELECT version, published_at FROM storefront_releases WHERE store_id = $1 ORDER BY version DESC LIMIT 20")
            .bind(store_id)
            .fetch_all(&mut **tx)
            .await?;
    Ok(json!({
        "draft": complete_draft(draft, settings), "published": published, "version": version, "publishedAt": published_at,
        "history": history.into_iter().map(|(v, at)| json!({ "version": v, "publishedAt": at })).collect::<Vec<_>>(),
    }))
}

pub async fn studio(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let settings = auth.store.settings.clone();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let value = studio_state(&mut tx, auth.store.id, &settings).await?;
    tx.commit().await?;
    Ok(Json(value))
}

#[derive(Deserialize)]
pub struct DraftInput {
    layout: Value,
    version: i32,
}

pub async fn save_draft(State(state): State<AppState>, auth: Auth, Json(input): Json<DraftInput>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let settings = auth.store.settings.clone();
    let layout = validate_layout_with(&input.layout, &design::published(&settings))?;
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let updated = sqlx::query("UPDATE storefront_layouts SET draft = $1, version = version + 1 WHERE store_id = $2 AND version = $3")
        .bind(&layout)
        .bind(auth.store.id)
        .bind(input.version)
        .execute(&mut *tx)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(AppError::stale());
    }
    let value = studio_state(&mut tx, auth.store.id, &settings).await?;
    tx.commit().await?;
    Ok(Json(value))
}

pub async fn publish(State(state): State<AppState>, auth: Auth) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let mut settings = auth.store.settings.clone();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let next: i32 = sqlx::query_scalar("SELECT coalesce(max(version),0) + 1 FROM storefront_releases WHERE store_id = $1")
        .bind(auth.store.id)
        .fetch_one(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO storefront_releases (store_id, version, layout) SELECT store_id, $2, draft FROM storefront_layouts WHERE store_id = $1")
        .bind(auth.store.id)
        .bind(next)
        .execute(&mut *tx)
        .await?;
    let draft: Value = sqlx::query_scalar(
        "UPDATE storefront_layouts SET published = draft, published_at = now(), version = version + 1 WHERE store_id = $1 RETURNING draft",
    )
    .bind(auth.store.id)
    .fetch_one(&mut *tx)
    .await?;
    // Every storefront page reads the design from the store settings (cached with the store).
    let theme = complete_draft(draft, &settings)["theme"].clone();
    settings["design"] = theme;
    sqlx::query("UPDATE stores SET settings = $1 WHERE id = $2")
        .bind(&settings)
        .bind(auth.store.id)
        .execute(&mut *tx)
        .await?;
    let value = studio_state(&mut tx, auth.store.id, &settings).await?;
    crate::audit::record(
        &mut tx,
        &auth,
        "studio.publish",
        "storefront",
        Some(next.to_string()),
        json!({ "version": next }),
    )
    .await?;
    tx.commit().await?;
    state.stores.invalidate(&auth.store.hostname);
    Ok(Json(value))
}

#[derive(Deserialize)]
pub struct RestoreInput {
    version: i32,
}

pub async fn restore(State(state): State<AppState>, auth: Auth, Json(input): Json<RestoreInput>) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    let settings = auth.store.settings.clone();
    let mut tx = db::tenant_tx(&state.pool, auth.store.id).await?;
    let updated = sqlx::query(
        "UPDATE storefront_layouts SET draft = r.layout, version = storefront_layouts.version + 1
           FROM storefront_releases r WHERE storefront_layouts.store_id = $1 AND r.store_id = $1 AND r.version = $2",
    )
    .bind(auth.store.id)
    .bind(input.version)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(AppError::not_found());
    }
    let value = studio_state(&mut tx, auth.store.id, &settings).await?;
    crate::audit::record(
        &mut tx,
        &auth,
        "studio.restore",
        "storefront",
        Some(input.version.to_string()),
        json!({ "version": input.version }),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(value))
}

/// Built-in store templates (theme + sections), personalised with the store name.
pub async fn templates(auth: Auth) -> AppResult<Json<Value>> {
    auth.require(Role::Manager)?;
    Ok(Json(json!({ "templates": design::templates(&auth.store.name) })))
}
