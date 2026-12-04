//! Platform host pages: landing, store directory (demo), signup and the Core portal picker.

use super::render;
use crate::{core_bridge, error::AppResult, state::AppState};
use askama::Template;
use axum::{
    extract::State,
    http::{request::Parts, HeaderMap},
    response::{IntoResponse, Redirect, Response},
};
use axum_extra::extract::cookie::CookieJar;

pub struct StoreLink {
    pub name: String,
    pub url: String,
    pub demo_url: Option<String>,
    pub tagline: String,
}

#[derive(Template)]
#[template(path = "platform.html")]
struct Landing {
    v: &'static str,
    stores: Vec<StoreLink>,
    open_signup: bool,
    core_login: bool,
    store_domain: String,
    port_suffix: String,
}

pub async fn landing(state: &AppState, _parts: &Parts) -> AppResult<Response> {
    let mut stores = Vec::new();
    if state.config.demo {
        let rows: Vec<(String, String, serde_json::Value)> = sqlx::query_as(
            "SELECT name, hostname, settings FROM stores WHERE NOT managed AND status = 'active' ORDER BY created_at LIMIT 12",
        )
        .fetch_all(&state.pool)
        .await?;
        stores = rows
            .into_iter()
            .map(|(name, hostname, settings)| {
                let url = state.config.origin_for(&hostname);
                StoreLink {
                    name,
                    demo_url: Some(format!("{url}/api/v1/auth/demo")),
                    url,
                    tagline: settings["tagline"].as_str().unwrap_or_default().to_string(),
                }
            })
            .collect();
    }
    let port_suffix = match state.config.public_port.as_str() {
        "" | "80" | "443" => String::new(),
        port => format!(":{port}"),
    };
    Ok(render(Landing {
        v: super::asset_version(),
        stores,
        open_signup: state.config.open_signup,
        core_login: state.config.core.is_some(),
        store_domain: state.config.store_domain.clone(),
        port_suffix,
    }))
}

#[derive(Template)]
#[template(path = "select.html")]
struct Select {
    v: &'static str,
    sites: Vec<(String, String, String, bool)>,
}

/// `/select` on the platform host: the merchant's stores from Core (portal session).
/// Store hosts never carry the portal cookie, so the page only exists on the platform host.
pub async fn select(State(state): State<AppState>, headers: HeaderMap, jar: CookieJar) -> Response {
    if state.config.core.is_none() || !core_bridge::is_platform_host(&state, &headers) {
        return crate::error::AppError::not_found().into_response();
    }
    match core_bridge::portal_sites(&state, &jar).await {
        Some(sites) => render(Select {
            v: super::asset_version(),
            sites: sites
                .into_iter()
                .map(|(host, name, status)| {
                    (
                        format!("{}/api/auth/bridge/start", state.config.origin_for(&host)),
                        name,
                        host,
                        status == "ready",
                    )
                })
                .collect(),
        }),
        None => Redirect::to("/#login").into_response(),
    }
}
