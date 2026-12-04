//! SUMAH Commerce server library: the binary in `main.rs` is a thin CLI around it.
// Query rows are read into tuples next to the SQL that defines them.
#![allow(clippy::type_complexity)]

pub mod api;
pub mod audit;
pub mod auth;
pub mod commerce;
pub mod config;
pub mod core_bridge;
pub mod db;
pub mod design;
pub mod error;
pub mod legacy;
pub mod provision;
pub mod rate_limit;
pub mod seed;
pub mod state;
pub mod tenancy;
pub mod web;

use axum::{
    extract::DefaultBodyLimit,
    http::{header, HeaderValue},
    response::IntoResponse,
    routing::get,
    Router,
};
use state::AppState;
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

/// The complete HTTP application (API, storefront, admin SPA, static files).
pub fn app(state: AppState) -> Router {
    let config = &state.config;
    let admin_index = config.admin_dir.join("index.html");
    let admin = ServeDir::new(&config.admin_dir).fallback(ServeFile::new(&admin_index));
    let statics = Router::new()
        .nest_service("/static", ServeDir::new(&config.static_dir))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=3600"),
        ));

    Router::new()
        .merge(api::router(state.clone()))
        .merge(web::router())
        .route("/health", get(|| async { "ok" }))
        .route("/admin", get(|| async { axum::response::Redirect::permanent("/admin/") }))
        .nest_service("/admin/", admin)
        .merge(statics)
        .fallback(|| async { web::not_found_page().into_response() })
        .layer(DefaultBodyLimit::max(6 * 1024 * 1024))
        .layer(CompressionLayer::new())
        .layer(SetResponseHeaderLayer::if_not_present(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(SetResponseHeaderLayer::if_not_present(header::REFERRER_POLICY, HeaderValue::from_static("strict-origin-when-cross-origin")))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static("default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"),
        ))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
