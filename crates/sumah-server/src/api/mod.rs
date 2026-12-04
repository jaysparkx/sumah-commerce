//! JSON API under `/api/v1` (contract: docs/API.md) and Core's internal endpoints.

mod catalog;
mod insights;
mod money;
mod orders;
mod people;
pub(crate) mod setup;
pub mod shop;

use crate::{auth, core_bridge, error::AppError, state::AppState};
use axum::{
    extract::Request,
    http::Method,
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Router,
};
use serde::{Deserialize, Serialize};

/// Pagination. Kept as strings because `#[serde(flatten)]` query structs cannot
/// deserialize numbers directly.
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PageQuery {
    page: Option<String>,
    page_size: Option<String>,
}

impl PageQuery {
    pub fn limits(&self) -> (i64, i64) {
        let number = |v: &Option<String>| v.as_deref().and_then(|s| s.parse::<i64>().ok());
        let size = number(&self.page_size).unwrap_or(25).clamp(1, 100);
        let page = number(&self.page).unwrap_or(1).clamp(1, 100_000);
        (size, (page - 1) * size)
    }
}

#[derive(Serialize)]
pub struct Page<T: Serialize> {
    pub items: Vec<T>,
    pub total: i64,
}

/// CSRF guard: browsers cannot send this custom header cross-origin without a CORS
/// preflight, and the API never enables CORS.
async fn require_csrf_header(request: Request, next: Next) -> Response {
    let safe = matches!(*request.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let marked = request.headers().get("x-requested-with").is_some_and(|v| v == "sumah");
    if safe || marked {
        next.run(request).await
    } else {
        AppError::new(axum::http::StatusCode::FORBIDDEN, "csrf", "طلب غير مسموح.").into_response()
    }
}

pub fn router(state: AppState) -> Router<AppState> {
    let admin = Router::new()
        .route("/dashboard", get(insights::dashboard))
        .route("/orders", get(orders::list).post(orders::create))
        .route("/orders/{id}", get(orders::get).patch(orders::patch))
        .route("/orders/{id}/transition", post(orders::transition))
        .route("/orders/{id}/receipt", get(orders::receipt))
        .route("/categories", get(catalog::categories).post(catalog::create_category))
        .route("/categories/reorder", post(catalog::reorder_categories))
        .route(
            "/categories/{id}",
            axum::routing::patch(catalog::update_category).delete(catalog::delete_category),
        )
        .route("/products", get(catalog::products).post(catalog::create_product))
        .route(
            "/products/{id}",
            get(catalog::product).put(catalog::update_product).delete(catalog::archive_product),
        )
        .route("/inventory", get(catalog::inventory))
        .route("/inventory/{id}/adjust", post(catalog::adjust))
        .route("/inventory/{id}/movements", get(catalog::movements))
        .route("/media", get(catalog::media).post(catalog::upload))
        .route("/customers", get(people::customers))
        .route("/customers/{id}", get(people::customer).patch(people::update_customer))
        .route("/team", get(people::team).post(people::add_member))
        .route(
            "/team/{id}",
            axum::routing::patch(people::update_member).delete(people::remove_member),
        )
        .route("/promotions", get(money::promotions).post(money::create_promotion))
        .route(
            "/promotions/{id}",
            axum::routing::patch(money::update_promotion).delete(money::delete_promotion),
        )
        .route("/delivery-zones", get(money::zones).put(money::save_zones))
        .route("/expenses", get(money::expenses).post(money::create_expense))
        .route(
            "/expenses/{id}",
            axum::routing::patch(money::update_expense).delete(money::delete_expense),
        )
        .route("/reports", get(insights::reports))
        .route("/reports/orders.csv", get(insights::orders_csv))
        .route("/notifications", get(insights::notifications))
        .route("/notifications/read", post(insights::mark_read))
        .route("/settings", get(setup::get_settings).put(setup::put_settings))
        .route("/studio", get(setup::studio))
        .route("/studio/draft", put(setup::save_draft))
        .route("/studio/publish", post(setup::publish))
        .route("/studio/restore", post(setup::restore))
        .route("/studio/templates", get(setup::templates))
        .route("/activity", get(crate::audit::list));

    let v1 = Router::new()
        .route("/auth/login", post(auth::login))
        .route("/auth/logout", post(auth::logout))
        .route("/auth/me", get(auth::me))
        .route("/auth/demo", get(auth::demo))
        .route("/store/quote", post(shop::quote))
        .route("/store/checkout", post(shop::checkout))
        .route("/store/orders/{public_id}", get(shop::track))
        .route("/platform/signup", post(shop::signup))
        .route("/platform/login", post(core_bridge::portal_login))
        .nest("/admin", admin)
        .layer(middleware::from_fn(require_csrf_header))
        .with_state(state.clone());

    Router::new()
        .nest("/api/v1", v1)
        .route("/api/internal/v1/workspaces", post(core_bridge::provision))
        .route("/api/internal/v1/summaries", get(core_bridge::summaries))
        .route("/api/auth/bridge/start", get(core_bridge::bridge_start))
        .route("/api/auth/bridge/authorize", get(core_bridge::bridge_authorize))
        .route("/api/auth/bridge/callback", get(core_bridge::bridge_callback))
}
