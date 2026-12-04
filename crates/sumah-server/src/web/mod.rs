//! Server-rendered HTML: tenant storefronts and the platform landing page.
//! Pages ship one small CSS file and one small script (`/static/store.js`).

mod platform;
mod storefront;

use crate::{error::AppError, state::AppState, tenancy::Store};
use askama::Template;
use axum::{
    http::StatusCode,
    response::{Html, IntoResponse, Response},
    routing::get,
    Router,
};
use sumah_domain::money::format_minor;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(storefront::home))
        .route("/products", get(storefront::products))
        .route("/c/{slug}", get(storefront::category))
        .route("/p/{slug}", get(storefront::product))
        .route("/checkout", get(storefront::checkout))
        .route("/track/{public_id}", get(storefront::track))
        .route("/track", get(storefront::legacy_track))
        .route("/media/{file}", get(storefront::media))
        .route("/select", get(platform::select))
}

pub fn render<T: Template>(template: T) -> Response {
    match template.render() {
        Ok(html) => Html(html).into_response(),
        Err(error) => AppError::Internal(error.into()).into_response(),
    }
}

/// Shared chrome for every storefront page.
pub struct Shell {
    pub store_name: String,
    pub tagline: String,
    pub logo: Option<String>,
    pub theme_css: String,
    pub body_class: String,
    pub announcement: Option<String>,
    pub phone: String,
    pub whatsapp: Option<String>,
    pub instagram: String,
    pub facebook: String,
    pub tiktok: String,
    pub address: String,
    pub description: String,
    pub currency: &'static str,
    pub accepting_orders: bool,
    /// eWAY instalments offered at checkout (demo: no money moves).
    pub eway: bool,
    pub year: i32,
    pub v: &'static str,
}

impl Shell {
    /// Uses `theme` (a Studio draft or template theme) instead of the published design.
    pub fn apply_theme(&mut self, theme: &serde_json::Value) {
        let out = crate::design::render(theme);
        self.theme_css = out.css;
        self.body_class = out.body_class;
    }
}

/// Cache-busting token for `/static` assets: changes on every server start (deploy).
pub fn asset_version() -> &'static str {
    static VERSION: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    VERSION.get_or_init(|| chrono::Utc::now().timestamp().to_string())
}

impl Shell {
    pub fn of(store: &Store) -> Self {
        let s = &store.settings;
        let text = |path: &[&str]| store.setting_str(path);
        let theme = crate::design::render(&crate::design::published(s));
        let announcement = (s["announcement"]["enabled"].as_bool() == Some(true))
            .then(|| text(&["announcement", "text"]))
            .filter(|t| !t.is_empty());
        let whatsapp = sumah_domain::iraq::normalize_mobile(&text(&["whatsapp"]))
            .map(|n| format!("https://wa.me/{}", sumah_domain::iraq::whatsapp_number(&n)));
        let logo = s["logoUrl"].as_str().filter(|l| l.starts_with("/media/")).map(String::from);
        Shell {
            store_name: store.name.clone(),
            tagline: text(&["tagline"]),
            logo,
            theme_css: theme.css,
            body_class: theme.body_class,
            announcement,
            phone: text(&["phone"]),
            whatsapp,
            instagram: text(&["socials", "instagram"]),
            facebook: text(&["socials", "facebook"]),
            tiktok: text(&["socials", "tiktok"]),
            address: text(&["address"]),
            description: text(&["description"]),
            currency: store.currency.code(),
            accepting_orders: store.accepting_orders(),
            eway: s["eway"]["enabled"].as_bool() == Some(true),
            year: chrono::Datelike::year(&chrono::Utc::now()),
            v: asset_version(),
        }
    }
}

pub fn money(minor: i64, store: &Store) -> String {
    format_minor(minor, store.currency)
}

#[derive(Template)]
#[template(path = "message.html")]
pub struct MessagePage {
    pub title: String,
    pub body: String,
    pub v: &'static str,
}

pub fn not_found_page() -> Response {
    let page = MessagePage {
        v: asset_version(),
        title: "الصفحة غير موجودة".into(),
        body: "تأكد من الرابط أو عد إلى الصفحة الرئيسية.".into(),
    };
    (StatusCode::NOT_FOUND, render(page)).into_response()
}
