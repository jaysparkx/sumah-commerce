//! Merchant authentication: opaque session tokens (stored hashed), Argon2 passwords,
//! role checks. Managed stores delegate identity to SUMAH Core on every request.

use crate::{
    core_bridge,
    error::{AppError, AppResult},
    state::AppState,
    tenancy::{Store, Tenant},
};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{FromRequestParts, State},
    http::{request::Parts, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{Duration, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use uuid::Uuid;

pub const SESSION_COOKIE: &str = "sumah_session";
const SESSION_HOURS: i64 = 12;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Sales,
    Manager,
    Owner,
}

impl Role {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "owner" => Some(Self::Owner),
            "manager" => Some(Self::Manager),
            "sales" => Some(Self::Sales),
            _ => None,
        }
    }
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Manager => "manager",
            Self::Sales => "sales",
        }
    }
}

#[derive(Clone, Debug)]
pub struct Auth {
    pub user_id: Option<Uuid>,
    pub name: String,
    pub username: String,
    pub role: Role,
    pub store: Arc<Store>,
    /// Core session token for managed stores (team actions are proxied with it).
    pub core_token: Option<String>,
}

impl Auth {
    pub fn require(&self, minimum: Role) -> AppResult<()> {
        if self.role >= minimum {
            Ok(())
        } else {
            Err(AppError::forbidden())
        }
    }
    pub fn actor_name(&self) -> String {
        if self.name.is_empty() {
            self.username.clone()
        } else {
            self.name.clone()
        }
    }
}

pub fn hash_password(password: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| anyhow::anyhow!("hash: {e}"))
}

fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash).is_ok_and(|parsed| Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok())
}

fn new_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn token_hash(token: &str) -> String {
    let digest = Sha256::digest(token.as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn session_cookie(state: &AppState, token: String, max_age_hours: Option<i64>) -> Cookie<'static> {
    let mut cookie = Cookie::build((SESSION_COOKIE, token))
        .http_only(true)
        .same_site(SameSite::Lax)
        .path("/")
        .secure(state.config.https)
        .build();
    if let Some(hours) = max_age_hours {
        cookie.set_max_age(time_duration(hours));
    }
    cookie
}

fn time_duration(hours: i64) -> time::Duration {
    time::Duration::hours(hours)
}

pub async fn create_session(state: &AppState, store_id: Uuid, user_id: Option<Uuid>, core: Option<(String, Value)>) -> AppResult<String> {
    let token = new_token();
    sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
        .execute(&state.pool)
        .await?;
    sqlx::query("INSERT INTO sessions (token_hash, store_id, user_id, core_token, core_user, expires_at) VALUES ($1,$2,$3,$4,$5,$6)")
        .bind(token_hash(&token))
        .bind(store_id)
        .bind(user_id)
        .bind(core.as_ref().map(|(t, _)| t.clone()))
        .bind(core.map(|(_, u)| u))
        .bind(Utc::now() + Duration::hours(SESSION_HOURS))
        .execute(&state.pool)
        .await?;
    Ok(token)
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    user_id: Option<Uuid>,
    core_token: Option<String>,
    name: Option<String>,
    username: Option<String>,
    role: Option<String>,
}

impl FromRequestParts<AppState> for Auth {
    type Rejection = AppError;
    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let Tenant(store) = Tenant::from_request_parts(parts, state).await?;
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar
            .get(SESSION_COOKIE)
            .map(|c| c.value().to_string())
            .ok_or_else(AppError::unauthenticated)?;
        let row: Option<SessionRow> = sqlx::query_as(
            "SELECT s.user_id, s.core_token, u.name, u.username, m.role
               FROM sessions s
               LEFT JOIN users u ON u.id = s.user_id
               LEFT JOIN memberships m ON m.user_id = s.user_id AND m.store_id = s.store_id
              WHERE s.token_hash = $1 AND s.store_id = $2 AND s.expires_at > now()",
        )
        .bind(token_hash(&token))
        .bind(store.id)
        .fetch_optional(&state.pool)
        .await?;
        let row = row.ok_or_else(AppError::unauthenticated)?;
        if let Some(core_token) = row.core_token {
            // Core re-checks membership and subscription on every request.
            let user = core_bridge::session(state, &store, &core_token)
                .await
                .ok_or_else(AppError::unauthenticated)?;
            return Ok(Auth {
                user_id: None,
                name: user.name,
                username: user.username,
                role: if user.role == "sales" { Role::Sales } else { Role::Owner },
                store,
                core_token: Some(core_token),
            });
        }
        let role = row.role.as_deref().and_then(Role::parse).ok_or_else(AppError::unauthenticated)?;
        Ok(Auth {
            user_id: row.user_id,
            name: row.name.unwrap_or_default(),
            username: row.username.unwrap_or_default(),
            role,
            store,
            core_token: None,
        })
    }
}

#[derive(Deserialize)]
pub struct LoginInput {
    username: String,
    password: String,
    #[serde(default)]
    otp: Option<String>,
}

pub fn me_json(state: &AppState, auth: &Auth) -> Value {
    let store = &auth.store;
    let logo = store.setting_str(&["logoUrl"]);
    json!({
        "user": { "id": auth.user_id.map(|u| u.to_string()).unwrap_or_default(), "name": auth.name, "username": auth.username },
        "role": auth.role.as_str(),
        "store": {
            "id": store.id, "name": store.name, "slug": store.slug, "hostname": store.hostname,
            "currency": store.currency.code(),
            "logoUrl": if logo.is_empty() { Value::Null } else { Value::String(logo) },
            "storefrontUrl": state.config.origin_for(&store.hostname),
        }
    })
}

pub async fn login(
    State(state): State<AppState>,
    Tenant(store): Tenant,
    crate::rate_limit::ClientIp(ip): crate::rate_limit::ClientIp,
    jar: CookieJar,
    Json(input): Json<LoginInput>,
) -> AppResult<Response> {
    let username = input.username.trim().to_lowercase();
    state
        .limits
        .check(&format!("login:ip:{}:{ip}", store.id), crate::rate_limit::LOGIN_PER_IP)?;
    state
        .limits
        .check(&format!("login:user:{}:{username}", store.id), crate::rate_limit::LOGIN_PER_ACCOUNT)?;
    let denied = || {
        AppError::new(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
            "اسم المستخدم أو كلمة المرور غير صحيحة.",
        )
    };
    if username.is_empty() || input.password.len() > 256 {
        return Err(denied());
    }
    if store.managed {
        let (token, user) = core_bridge::login(&state, &store, &username, &input.password, input.otp.as_deref())
            .await
            .ok_or_else(denied)?;
        let user_json = json!({ "name": user.name, "username": user.username, "role": user.role });
        let session = create_session(&state, store.id, None, Some((token, user_json))).await?;
        let auth = Auth {
            user_id: None,
            name: user.name,
            username: user.username,
            role: if user.role == "sales" { Role::Sales } else { Role::Owner },
            store: store.clone(),
            core_token: None,
        };
        return Ok((jar.add(session_cookie(&state, session, None)), Json(me_json(&state, &auth))).into_response());
    }
    #[derive(sqlx::FromRow)]
    struct Row {
        id: Uuid,
        name: String,
        username: String,
        password_hash: String,
        role: String,
    }
    let row: Option<Row> = sqlx::query_as(
        "SELECT u.id, u.name, u.username, u.password_hash, m.role FROM users u
           JOIN memberships m ON m.user_id = u.id AND m.store_id = $2 WHERE u.username = $1",
    )
    .bind(&username)
    .bind(store.id)
    .fetch_optional(&state.pool)
    .await?;
    // Verify against a dummy hash when the user is unknown to keep timing uniform.
    let dummy = "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Q3cvR7VxD3lK4F0J0v4H2mK1o7cC2yH1m3f5V6pQh2E";
    let valid = match &row {
        Some(r) => verify_password(&input.password, &r.password_hash),
        None => {
            verify_password(&input.password, dummy);
            false
        }
    };
    let row = row.filter(|_| valid).ok_or_else(denied)?;
    let token = create_session(&state, store.id, Some(row.id), None).await?;
    let auth = Auth {
        user_id: Some(row.id),
        name: row.name,
        username: row.username,
        role: Role::parse(&row.role).unwrap_or(Role::Sales),
        store,
        core_token: None,
    };
    Ok((jar.add(session_cookie(&state, token, None)), Json(me_json(&state, &auth))).into_response())
}

pub async fn logout(State(state): State<AppState>, jar: CookieJar) -> AppResult<Response> {
    if let Some(cookie) = jar.get(SESSION_COOKIE) {
        let removed: Option<(Uuid, Option<String>)> =
            sqlx::query_as("DELETE FROM sessions WHERE token_hash = $1 RETURNING store_id, core_token")
                .bind(token_hash(cookie.value()))
                .fetch_optional(&state.pool)
                .await?;
        // Managed stores: also revoke the Core store session so the token cannot be reused.
        if let Some((store_id, Some(core_token))) = removed {
            core_bridge::logout(&state, store_id, &core_token).await;
        }
    }
    let removal = Cookie::build((SESSION_COOKIE, "")).path("/").build();
    Ok((jar.remove(removal), Json(json!({ "ok": true }))).into_response())
}

pub async fn me(State(state): State<AppState>, auth: Auth) -> Json<Value> {
    Json(me_json(&state, &auth))
}

/// Local demo shortcut (SUMAH_DEMO=1): signs in as the store owner and opens the admin.
pub async fn demo(State(state): State<AppState>, Tenant(store): Tenant, jar: CookieJar) -> AppResult<Response> {
    if !state.config.demo || store.managed {
        return Err(AppError::not_found());
    }
    let owner: Option<(Uuid,)> =
        sqlx::query_as("SELECT user_id FROM memberships WHERE store_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1")
            .bind(store.id)
            .fetch_optional(&state.pool)
            .await?;
    let (user_id,) = owner.ok_or_else(AppError::not_found)?;
    let token = create_session(&state, store.id, Some(user_id), None).await?;
    Ok((jar.add(session_cookie(&state, token, None)), Redirect::to("/admin/")).into_response())
}
