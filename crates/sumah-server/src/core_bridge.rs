//! Integration with SUMAH Core (repo Sumah-Platform). Core owns identities, memberships,
//! subscriptions and domains; this module is the only place that talks to it.
//! All calls are skipped when the four Core keys are not configured.

use crate::{
    auth::{self, SESSION_COOKIE},
    db,
    error::{AppError, AppResult},
    state::AppState,
    tenancy::Store,
};
use axum::body::Bytes;
use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::RngCore;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use uuid::Uuid;

pub const PORTAL_COOKIE: &str = "sumah_portal";
const BRIDGE_COOKIE: &str = "sumah_bridge";

#[derive(Deserialize, Clone, Debug)]
pub struct CoreUser {
    #[serde(default)]
    pub name: String,
    pub username: String,
    pub role: String,
}

async fn identity(state: &AppState, action: &str, body: Value) -> Option<Value> {
    let core = state.config.core.as_ref()?;
    let response = state
        .http
        .post(format!("{}/internal/v1/identity/{action}", core.origin))
        .bearer_auth(&core.identity_key)
        .json(&body)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.json().await.ok()
}

pub async fn login(state: &AppState, store: &Store, username: &str, password: &str, otp: Option<&str>) -> Option<(String, CoreUser)> {
    let mut body = json!({ "storeId": store.id, "username": username, "password": password, "remember": false });
    if let Some(otp) = otp.filter(|o| !o.is_empty()) {
        body["otp"] = json!(otp);
    }
    let value = identity(state, "login", body).await?;
    let token = value["token"].as_str()?.to_string();
    let user: CoreUser = serde_json::from_value(value["user"].clone()).ok()?;
    Some((token, user))
}

/// Revoke the Core-side store session (best effort; the local session is deleted regardless).
pub async fn logout(state: &AppState, store_id: Uuid, token: &str) {
    let _ = identity(state, "logout", json!({ "storeId": store_id, "token": token })).await;
}

pub async fn session(state: &AppState, store: &Store, token: &str) -> Option<CoreUser> {
    let value = identity(state, "session", json!({ "storeId": store.id, "token": token })).await?;
    serde_json::from_value(value).ok()
}

/// Refresh status / commerce flags of a managed store from Core's domain resolver.
/// Core is authoritative: an unknown or mismatched mapping suspends the store, and when
/// Core cannot be reached the storefront stays readable but new orders are refused.
pub async fn refresh_entitlements(state: &AppState, store: &mut Store) {
    let Some(core) = state.config.core.as_ref() else { return };
    let url = format!("{}/internal/v1/domains?hostname={}", core.origin, store.hostname);
    let response = match state.http.get(url).bearer_auth(&core.domain_key).send().await {
        Ok(response) => response,
        Err(error) => {
            tracing::warn!(%error, "SUMAH Core domain resolution unavailable");
            store.commerce_allowed = false;
            return;
        }
    };
    if response.status() == StatusCode::NOT_FOUND {
        store.status = "suspended".into();
        return;
    }
    let value = match response.status().is_success() {
        true => response.json::<Value>().await.ok(),
        false => None,
    };
    let Some(value) = value else {
        tracing::warn!("SUMAH Core domain resolution refused or malformed");
        store.commerce_allowed = false;
        return;
    };
    let same_store = value["id"].as_str().and_then(|id| Uuid::parse_str(id).ok()) == Some(store.id)
        && value["hostname"].as_str() == Some(store.hostname.as_str());
    if !same_store {
        store.status = "suspended".into();
        return;
    }
    store.status = if value["status"].as_str() == Some("suspended") {
        "suspended".into()
    } else {
        "active".into()
    };
    store.commerce_allowed = value["commerceAllowed"].as_bool().unwrap_or(false);
    store.product_limit = value["productLimit"].as_i64().map(|n| n.clamp(0, i64::from(i32::MAX)) as i32);
}

fn bearer_matches(headers: &HeaderMap, expected: &str) -> bool {
    let Some(given) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
    else {
        return false;
    };
    given.len() == expected.len() && bool::from(given.as_bytes().ct_eq(expected.as_bytes()))
}

fn service_denied() -> AppError {
    AppError::new(
        StatusCode::FORBIDDEN,
        "service_authentication_required",
        "service authentication required",
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceInput {
    store_id: Uuid,
    organization_id: Uuid,
    hostname: String,
    name: String,
    template: String,
}

/// `POST /api/internal/v1/workspaces` — Core provisions a store. Idempotent.
/// The bearer key is checked before the body is parsed, so unauthenticated callers always
/// get 403 and learn nothing about the payload schema.
pub async fn provision(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> AppResult<Response> {
    let core = state.config.core.as_ref().ok_or_else(service_denied)?;
    if !bearer_matches(&headers, &core.provision_key) || headers.contains_key(header::ORIGIN) {
        return Err(service_denied());
    }
    let input: WorkspaceInput = serde_json::from_slice(&body)
        .map_err(|_| AppError::new(StatusCode::UNPROCESSABLE_ENTITY, "invalid_workspace", "invalid workspace"))?;
    let idempotency = headers.get("idempotency-key").and_then(|v| v.to_str().ok()).unwrap_or_default();
    if idempotency != input.store_id.to_string() {
        return Err(AppError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_idempotency_key",
            "invalid idempotency key",
        ));
    }
    let slug = input.hostname.split('.').next().unwrap_or_default().to_string();
    let reserved = ["store", "api", "admin", "auth", "www", "signal", "crumb", "new"];
    let name = input.name.trim();
    if !sumah_domain::text::is_valid_store_slug(&slug)
        || input.hostname != state.config.store_hostname(&slug)
        || reserved.contains(&slug.as_str())
        || name.is_empty()
        || name.chars().count() > 120
        || !["essential", "kitchen", "electronics"].contains(&input.template.as_str())
    {
        return Err(AppError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_workspace",
            "invalid workspace",
        ));
    }
    let existing: Option<(Uuid, Option<Uuid>, String)> =
        sqlx::query_as("SELECT id, organization_id, hostname FROM stores WHERE id = $1 OR hostname = $2")
            .bind(input.store_id)
            .bind(&input.hostname)
            .fetch_optional(&state.pool)
            .await?;
    match existing {
        Some((id, org, host)) if id == input.store_id && org == Some(input.organization_id) && host == input.hostname => {}
        Some(_) => return Err(AppError::new(StatusCode::CONFLICT, "workspace_conflict", "workspace conflict")),
        None => {
            crate::provision::create_store(
                &state,
                input.store_id,
                Some(input.organization_id),
                &slug,
                &input.hostname,
                name,
                "IQD",
                true,
                &input.template,
            )
            .await?;
        }
    }
    Ok(
        Json(json!({ "storeId": input.store_id, "organizationId": input.organization_id, "hostname": input.hostname, "status": "ready" }))
            .into_response(),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SummaryQuery {
    store_id: Uuid,
    from: Option<String>,
    to: Option<String>,
}

/// `GET /api/internal/v1/summaries` — aggregate counts only, no customer data.
pub async fn summaries(State(state): State<AppState>, headers: HeaderMap, Query(query): Query<SummaryQuery>) -> AppResult<Response> {
    let core = state.config.core.as_ref().ok_or_else(service_denied)?;
    if !bearer_matches(&headers, &core.summary_key) {
        return Err(service_denied());
    }
    let parse = |v: &Option<String>| v.as_deref().map(|d| chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d"));
    let (from, to) = match (parse(&query.from), parse(&query.to)) {
        (Some(Err(_)), _) | (_, Some(Err(_))) => {
            return Err(AppError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_summary_query",
                "invalid query",
            ))
        }
        (from, to) => (from.and_then(Result::ok), to.and_then(Result::ok)),
    };
    if matches!((from, to), (Some(f), Some(t)) if f > t) {
        return Err(AppError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_summary_query",
            "invalid query",
        ));
    }
    let exists: Option<(String,)> = sqlx::query_as("SELECT currency FROM stores WHERE id = $1")
        .bind(query.store_id)
        .fetch_optional(&state.pool)
        .await?;
    let Some((currency,)) = exists else {
        return Err(AppError::new(StatusCode::NOT_FOUND, "unknown_workspace", "unknown workspace"));
    };
    let mut tx = db::tenant_tx(&state.pool, query.store_id).await?;
    // Core's contract: the period is a UTC calendar range; "completed" = delivered orders.
    let row: (i64, i64, i64, i64, i64, i64, bool) = sqlx::query_as(
        "WITH period AS (
           SELECT status, phone, total FROM orders
            WHERE ($1::date IS NULL OR created_at >= ($1::date)::timestamp AT TIME ZONE 'UTC')
              AND ($2::date IS NULL OR created_at < ($2::date + 1)::timestamp AT TIME ZONE 'UTC'))
         SELECT
           (SELECT count(*) FROM products WHERE status <> 'archived'),
           (SELECT count(*) FROM period),
           (SELECT count(*) FROM period WHERE status = 'delivered'),
           (SELECT count(DISTINCT phone) FROM period),
           (SELECT coalesce(sum(total),0)::bigint FROM period WHERE status = 'delivered'),
           (SELECT count(*) FROM variants WHERE NOT archived AND available <= low_stock_threshold),
           EXISTS(SELECT 1 FROM storefront_layouts WHERE published IS NOT NULL)",
    )
    .bind(from)
    .bind(to)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({
        "storeId": query.store_id, "currency": currency, "products": row.0, "orders": row.1, "completed": row.2,
        "customers": row.3, "completedOrderValue": row.4, "lowStock": row.5, "onboarded": row.6, "published": row.6,
        // Core validates with z.iso.datetime(), which rejects "+00:00" offsets.
        "asOf": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    }))
    .into_response())
}

fn random_b64() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn challenge_of(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn cookie(state: &AppState, name: &'static str, value: String, path: &'static str, max_age: Option<i64>) -> Cookie<'static> {
    let mut c = Cookie::build((name, value))
        .http_only(true)
        .same_site(SameSite::Lax)
        .path(path)
        .secure(state.config.https)
        .build();
    if let Some(seconds) = max_age {
        c.set_max_age(time::Duration::seconds(seconds));
    }
    c
}

/// Store host: `GET /api/auth/bridge/start` → redirect to the portal with a PKCE challenge.
pub async fn bridge_start(
    State(state): State<AppState>,
    crate::tenancy::Tenant(store): crate::tenancy::Tenant,
    jar: CookieJar,
) -> AppResult<Response> {
    if !store.managed || state.config.core.is_none() {
        return Err(AppError::not_found());
    }
    let (state_token, verifier) = (random_b64(), random_b64());
    let portal = state.config.origin_for(&state.config.platform_host);
    let url = format!(
        "{portal}/api/auth/bridge/authorize?hostname={}&state={state_token}&challenge={}",
        store.hostname,
        challenge_of(&verifier)
    );
    let jar = jar.add(cookie(
        &state,
        BRIDGE_COOKIE,
        format!("{state_token}.{verifier}"),
        "/api/auth/bridge/callback",
        Some(120),
    ));
    Ok((jar, Redirect::to(&url)).into_response())
}

#[derive(Deserialize)]
pub struct AuthorizeQuery {
    hostname: String,
    state: String,
    challenge: String,
}

/// Portal host: `GET /api/auth/bridge/authorize` → one-time code back to the store.
pub async fn bridge_authorize(
    State(state): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    Query(q): Query<AuthorizeQuery>,
) -> AppResult<Response> {
    if state.config.core.is_none() || !is_platform_host(&state, &headers) {
        return Err(AppError::not_found());
    }
    // No portal session: send the merchant to the portal login form on the landing page.
    let Some(portal_token) = jar.get(PORTAL_COOKIE).map(|c| c.value().to_string()) else {
        return Ok(Redirect::to("/#login").into_response());
    };
    let value = identity(
        &state,
        "portal-authorize",
        json!({ "token": portal_token, "hostname": q.hostname, "challenge": q.challenge }),
    )
    .await
    .ok_or_else(bridge_failed)?;
    let code = value["code"].as_str().ok_or_else(bridge_failed)?;
    let target = format!(
        "{}/api/auth/bridge/callback?code={code}&state={}",
        state.config.origin_for(&q.hostname),
        q.state
    );
    Ok(([(header::REFERRER_POLICY, "no-referrer")], Redirect::to(&target)).into_response())
}

/// True when the request targets the platform (portal) host rather than a store host.
pub fn is_platform_host(state: &AppState, headers: &HeaderMap) -> bool {
    let Some(raw) = headers.get(header::HOST).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let host = raw.rsplit_once(':').map_or(
        raw,
        |(name, port)| {
            if port.bytes().all(|b| b.is_ascii_digit()) {
                name
            } else {
                raw
            }
        },
    );
    host.eq_ignore_ascii_case(&state.config.platform_host)
}

fn bridge_failed() -> AppError {
    AppError::new(StatusCode::FORBIDDEN, "authorization_failed", "تعذّر إكمال تسجيل الدخول.")
}

#[derive(Deserialize)]
pub struct CallbackQuery {
    code: String,
    state: String,
}

/// Store host: `GET /api/auth/bridge/callback` → exchange the code and open the admin.
pub async fn bridge_callback(
    State(state): State<AppState>,
    crate::tenancy::Tenant(store): crate::tenancy::Tenant,
    jar: CookieJar,
    Query(q): Query<CallbackQuery>,
) -> AppResult<Response> {
    let stored = jar.get(BRIDGE_COOKIE).map(|c| c.value().to_string()).ok_or_else(bridge_failed)?;
    let (expected_state, verifier) = stored.split_once('.').ok_or_else(bridge_failed)?;
    if !bool::from(expected_state.as_bytes().ct_eq(q.state.as_bytes())) {
        return Err(bridge_failed());
    }
    let value = identity(
        &state,
        "portal-exchange",
        json!({ "code": q.code, "hostname": store.hostname, "verifier": verifier }),
    )
    .await
    .ok_or_else(bridge_failed)?;
    let core_token = value["token"].as_str().ok_or_else(bridge_failed)?.to_string();
    let user = session(&state, &store, &core_token).await.ok_or_else(bridge_failed)?;
    let user_json = json!({ "name": user.name, "username": user.username, "role": user.role });
    let token = auth::create_session(&state, store.id, None, Some((core_token, user_json))).await?;
    let jar = jar
        .remove(Cookie::build((BRIDGE_COOKIE, "")).path("/api/auth/bridge/callback").build())
        .add(cookie(&state, SESSION_COOKIE, token, "/", None));
    Ok((jar, [(header::REFERRER_POLICY, "no-referrer")], Redirect::to("/admin/")).into_response())
}

#[derive(Deserialize)]
pub struct PortalLogin {
    username: String,
    password: String,
    #[serde(default)]
    otp: Option<String>,
}

/// Platform host: `POST /api/v1/platform/login` — merchant portal login via Core.
pub async fn portal_login(
    State(state): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    Json(input): Json<PortalLogin>,
) -> AppResult<Response> {
    if state.config.core.is_none() || !is_platform_host(&state, &headers) {
        return Err(AppError::not_found());
    }
    let mut body = json!({ "username": input.username.trim().to_lowercase(), "password": input.password, "remember": false });
    if let Some(otp) = input.otp.filter(|o| !o.is_empty()) {
        body["otp"] = json!(otp);
    }
    let value = identity(&state, "portal-login", body)
        .await
        .ok_or_else(|| AppError::new(StatusCode::UNAUTHORIZED, "invalid_credentials", "تحقق من بيانات الدخول."))?;
    let token = value["token"].as_str().ok_or_else(bridge_failed)?.to_string();
    Ok((
        jar.add(cookie(&state, PORTAL_COOKIE, token, "/", None)),
        Json(json!({ "next": "/select" })),
    )
        .into_response())
}

/// Platform host: merchant's stores from Core.
pub async fn portal_sites(state: &AppState, jar: &CookieJar) -> Option<Vec<(String, String, String)>> {
    let token = jar.get(PORTAL_COOKIE)?.value().to_string();
    let value = identity(state, "portal-sites", json!({ "token": token })).await?;
    Some(
        value["sites"]
            .as_array()?
            .iter()
            .filter_map(|s| {
                Some((
                    s["hostname"].as_str()?.to_string(),
                    s["name"].as_str()?.to_string(),
                    s["status"].as_str()?.to_string(),
                ))
            })
            .collect(),
    )
}
