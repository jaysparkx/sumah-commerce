//! Host-based tenancy. The `Host` header is the only input that selects a store; the
//! resolved store is cached briefly so hot paths don't hit the database for it.

use crate::{error::AppError, state::AppState};
use axum::{extract::FromRequestParts, http::request::Parts};
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{Arc, RwLock},
    time::{Duration, Instant},
};
use sumah_domain::Currency;
use uuid::Uuid;

#[derive(Clone, Debug)]
pub struct Store {
    pub id: Uuid,
    pub slug: String,
    pub hostname: String,
    pub name: String,
    pub status: String,
    pub currency: Currency,
    pub managed: bool,
    pub commerce_allowed: bool,
    pub product_limit: Option<i32>,
    pub settings: Value,
}

impl Store {
    pub fn setting_str(&self, path: &[&str]) -> String {
        let mut value = &self.settings;
        for key in path {
            value = &value[*key];
        }
        value.as_str().unwrap_or_default().to_string()
    }
    pub fn accepting_orders(&self) -> bool {
        self.status != "suspended" && self.commerce_allowed && self.settings["acceptingOrders"].as_bool().unwrap_or(true)
    }
}

#[derive(sqlx::FromRow)]
struct StoreRow {
    id: Uuid,
    slug: String,
    hostname: String,
    name: String,
    status: String,
    currency: String,
    managed: bool,
    commerce_allowed: bool,
    product_limit: Option<i32>,
    settings: Value,
}

impl From<StoreRow> for Store {
    fn from(row: StoreRow) -> Self {
        Store {
            id: row.id,
            slug: row.slug,
            hostname: row.hostname,
            name: row.name,
            status: row.status,
            currency: Currency::parse(&row.currency).unwrap_or(Currency::Iqd),
            managed: row.managed,
            commerce_allowed: row.commerce_allowed,
            product_limit: row.product_limit,
            settings: row.settings,
        }
    }
}

const STORE_COLUMNS: &str = "id, slug, hostname, name, status, currency, managed, commerce_allowed, product_limit, settings";

#[derive(Default)]
pub struct StoreCache {
    entries: RwLock<HashMap<String, (Instant, Option<Arc<Store>>)>>,
}

const TTL: Duration = Duration::from_secs(15);

impl StoreCache {
    pub fn invalidate(&self, hostname: &str) {
        self.entries.write().expect("cache lock").remove(hostname);
    }
}

pub async fn load_store_by_host(state: &AppState, hostname: &str) -> Result<Option<Arc<Store>>, AppError> {
    if let Some((at, store)) = state.stores.entries.read().expect("cache lock").get(hostname) {
        if at.elapsed() < TTL {
            return Ok(store.clone());
        }
    }
    let row: Option<StoreRow> = sqlx::query_as(&format!("SELECT {STORE_COLUMNS} FROM stores WHERE hostname = $1"))
        .bind(hostname)
        .fetch_optional(&state.pool)
        .await?;
    let mut store: Option<Store> = row.map(Into::into);
    if let Some(found) = store.as_mut().filter(|s| s.managed) {
        crate::core_bridge::refresh_entitlements(state, found).await;
    }
    let store = store.map(Arc::new);
    state
        .stores
        .entries
        .write()
        .expect("cache lock")
        .insert(hostname.to_string(), (Instant::now(), store.clone()));
    Ok(store)
}

pub async fn load_store_by_id(state: &AppState, id: Uuid) -> Result<Option<Store>, AppError> {
    let row: Option<StoreRow> = sqlx::query_as(&format!("SELECT {STORE_COLUMNS} FROM stores WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await?;
    Ok(row.map(Into::into))
}

/// Request host without port, lowercased; `None` if malformed.
pub fn request_host(parts: &Parts) -> Option<String> {
    let raw = parts.headers.get(axum::http::header::HOST)?.to_str().ok()?.to_ascii_lowercase();
    let name = raw
        .rsplit_once(':')
        .map(|(name, port)| {
            if port.bytes().all(|b| b.is_ascii_digit()) {
                name
            } else {
                raw.as_str()
            }
        })
        .unwrap_or(&raw);
    let valid = !name.is_empty() && name.len() <= 253 && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
    valid.then(|| name.to_string())
}

pub enum Scope {
    Platform,
    Store(Arc<Store>),
}

pub async fn resolve_scope(state: &AppState, parts: &Parts) -> Result<Scope, AppError> {
    let host = request_host(parts).ok_or_else(AppError::not_found)?;
    if host == state.config.platform_host || host == "127.0.0.1" {
        return Ok(Scope::Platform);
    }
    match load_store_by_host(state, &host).await? {
        Some(store) => Ok(Scope::Store(store)),
        None => Err(AppError::new(
            axum::http::StatusCode::NOT_FOUND,
            "unknown_host",
            "المتجر غير موجود.",
        )),
    }
}

/// Extractor: the current store. Suspended stores are unavailable.
pub struct Tenant(pub Arc<Store>);

impl FromRequestParts<AppState> for Tenant {
    type Rejection = AppError;
    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        match resolve_scope(state, parts).await? {
            Scope::Store(store) if store.status == "suspended" => Err(AppError::new(
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                "store_suspended",
                "المتجر متوقف مؤقتاً.",
            )),
            Scope::Store(store) => Ok(Tenant(store)),
            Scope::Platform => Err(AppError::not_found()),
        }
    }
}
