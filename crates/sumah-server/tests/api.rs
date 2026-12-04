//! End-to-end tests through the real router and PostgreSQL.
//! Requires `TEST_DATABASE_URL` (a disposable database); skipped when unset.
//! Every test provisions its own store, so tests can run in parallel.

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sumah_server::{app, config::Config, db, provision, state::AppState};
use tower::ServiceExt;
use uuid::Uuid;

struct Harness {
    app: Router,
    state: AppState,
}

async fn harness() -> Option<Harness> {
    let url = std::env::var("TEST_DATABASE_URL").ok()?;
    std::env::set_var("DATABASE_URL", &url);
    std::env::set_var("SUMAH_DEMO", "1");
    let config = Config::from_env().expect("config");
    let pool = db::connect(&url).await.expect("connect");
    db::ensure_rls_applies(&pool)
        .await
        .expect("tests must run as a non-superuser role so RLS applies");
    db::migrate(&pool).await.expect("migrate");
    let state = AppState::new(config, pool);
    Some(Harness {
        app: app(state.clone()),
        state,
    })
}

struct TestStore {
    host: String,
    cookie: String,
    variant: Uuid,
}

impl Harness {
    async fn call(
        &self,
        method: &str,
        host: &str,
        path: &str,
        cookie: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value, Option<String>) {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header(header::HOST, host)
            .header("x-requested-with", "sumah");
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        let request = match body {
            Some(body) => request
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string())),
            None => request.body(Body::empty()),
        }
        .unwrap();
        let response = self.app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let set_cookie = response
            .headers()
            .get(header::SET_COOKIE)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.split(';').next().unwrap_or_default().to_string());
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null), set_cookie)
    }

    /// A fresh store with an owner session and one product variant with `stock` units.
    async fn store(&self, stock: i32) -> TestStore {
        let slug = format!("t{}", &Uuid::new_v4().simple().to_string()[..12]);
        let host = format!("{slug}.localhost");
        let id = Uuid::new_v4();
        provision::create_store(&self.state, id, None, &slug, &host, "متجر اختبار", "IQD", false, "essential")
            .await
            .unwrap();
        provision::add_member(&self.state, id, "Owner", &format!("{slug}-owner"), "password123", "owner")
            .await
            .unwrap();
        let (status, _, cookie) = self.call("GET", &host, "/api/v1/auth/demo", None, None).await;
        assert_eq!(status, StatusCode::SEE_OTHER);
        let cookie = cookie.expect("session cookie");
        let (status, product, _) = self
            .call("POST", &host, "/api/v1/admin/products", Some(&cookie), Some(json!({
                "title": "منتج", "status": "active", "description": "", "images": [], "options": [],
                "variants": [{ "sku": "X", "optionValues": [], "price": 10000, "cost": 4000, "lowStockThreshold": 1, "initialStock": stock }]
            })))
            .await;
        assert_eq!(status, StatusCode::OK, "{product}");
        let variant = Uuid::parse_str(product["variants"][0]["id"].as_str().unwrap()).unwrap();
        TestStore { host, cookie, variant }
    }
}

fn order(variant: Uuid, quantity: i64, key: Uuid) -> Value {
    json!({ "customerName": "زبون", "phone": "07701234567", "governorate": "بغداد", "address": "الكرادة شارع 62",
            "lines": [{ "variantId": variant, "quantity": quantity }], "idempotencyKey": key })
}

#[tokio::test]
async fn concurrent_checkouts_never_oversell() {
    let Some(h) = harness().await else {
        return eprintln!("TEST_DATABASE_URL not set; skipped");
    };
    let store = h.store(3).await;
    let mut tasks = Vec::new();
    for _ in 0..12 {
        let app = h.app.clone();
        let host = store.host.clone();
        let body = order(store.variant, 1, Uuid::new_v4());
        tasks.push(tokio::spawn(async move {
            let request = Request::post("/api/v1/store/checkout")
                .header(header::HOST, host)
                .header("x-requested-with", "sumah")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string()))
                .unwrap();
            app.oneshot(request).await.unwrap().status()
        }));
    }
    let mut ok = 0;
    for task in tasks {
        match task.await.unwrap() {
            StatusCode::OK => ok += 1,
            StatusCode::CONFLICT => {}
            other => panic!("unexpected status {other}"),
        }
    }
    assert_eq!(ok, 3, "exactly the available stock is sold");
    let (_, inventory, _) = h
        .call("GET", &store.host, "/api/v1/admin/inventory", Some(&store.cookie), None)
        .await;
    assert_eq!(inventory["items"][0]["available"], 0);
}

#[tokio::test]
async fn checkout_is_idempotent_and_server_priced() {
    let Some(h) = harness().await else { return };
    let store = h.store(10).await;
    let key = Uuid::new_v4();
    let mut body = order(store.variant, 2, key);
    body["total"] = json!(1); // ignored: clients cannot set prices
    let (s1, first, _) = h
        .call("POST", &store.host, "/api/v1/store/checkout", None, Some(body.clone()))
        .await;
    let (s2, second, _) = h.call("POST", &store.host, "/api/v1/store/checkout", None, Some(body)).await;
    assert_eq!((s1, s2), (StatusCode::OK, StatusCode::OK));
    assert_eq!(first["number"], second["number"]);
    let (_, list, _) = h.call("GET", &store.host, "/api/v1/admin/orders", Some(&store.cookie), None).await;
    assert_eq!(list["total"], 1);
    assert_eq!(list["items"][0]["total"], 20000 + 5000, "2 × 10,000 + Baghdad delivery");
}

#[tokio::test]
async fn sessions_and_rows_are_isolated_per_store() {
    let Some(h) = harness().await else { return };
    let a = h.store(5).await;
    let b = h.store(5).await;
    let (status, _, _) = h.call("GET", &b.host, "/api/v1/admin/dashboard", Some(&a.cookie), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "a session only works on its own store");
    let (status, _, _) = h
        .call(
            "POST",
            &b.host,
            "/api/v1/store/checkout",
            None,
            Some(order(a.variant, 1, Uuid::new_v4())),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "another store's variant is unknown here");

    // Row-level security: a transaction scoped to store B sees none of store A's rows.
    let store_b: Uuid = sqlx::query_scalar("SELECT id FROM stores WHERE hostname = $1")
        .bind(&b.host)
        .fetch_one(&h.state.pool)
        .await
        .unwrap();
    let mut tx = db::tenant_tx(&h.state.pool, store_b).await.unwrap();
    let foreign: i64 = sqlx::query_scalar("SELECT count(*) FROM variants WHERE id = $1")
        .bind(a.variant)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(foreign, 0);
}

#[tokio::test]
async fn cancelling_restocks_and_invalid_transitions_are_refused() {
    let Some(h) = harness().await else { return };
    let store = h.store(4).await;
    let (_, placed, _) = h
        .call(
            "POST",
            &store.host,
            "/api/v1/store/checkout",
            None,
            Some(order(store.variant, 3, Uuid::new_v4())),
        )
        .await;
    assert!(placed["number"].is_i64());
    let (_, list, _) = h.call("GET", &store.host, "/api/v1/admin/orders", Some(&store.cookie), None).await;
    let id = list["items"][0]["id"].as_str().unwrap().to_string();
    let path = format!("/api/v1/admin/orders/{id}/transition");
    let (status, _, _) = h
        .call(
            "POST",
            &store.host,
            &path,
            Some(&store.cookie),
            Some(json!({ "to": "delivered", "version": 1 })),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "pending cannot jump to delivered");
    let (status, cancelled, _) = h
        .call(
            "POST",
            &store.host,
            &path,
            Some(&store.cookie),
            Some(json!({ "to": "cancelled", "version": 1 })),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(cancelled["status"], "cancelled");
    let (_, inventory, _) = h
        .call("GET", &store.host, "/api/v1/admin/inventory", Some(&store.cookie), None)
        .await;
    assert_eq!(inventory["items"][0]["available"], 4, "stock returned");
}

#[tokio::test]
async fn mutations_require_the_csrf_header() {
    let Some(h) = harness().await else { return };
    let store = h.store(1).await;
    let request = Request::post("/api/v1/store/quote")
        .header(header::HOST, &store.host)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "lines": [] }).to_string()))
        .unwrap();
    assert_eq!(h.app.clone().oneshot(request).await.unwrap().status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn repeated_failed_logins_are_rate_limited() {
    let Some(h) = harness().await else { return };
    let store = h.store(1).await;
    let mut statuses = Vec::new();
    for _ in 0..12 {
        let (status, _, _) = h
            .call(
                "POST",
                &store.host,
                "/api/v1/auth/login",
                None,
                Some(json!({ "username": "nobody", "password": "wrong-password" })),
            )
            .await;
        statuses.push(status);
    }
    assert!(statuses[..10].iter().all(|s| *s == StatusCode::UNAUTHORIZED), "{statuses:?}");
    assert_eq!(statuses[11], StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn admin_changes_are_recorded_in_the_activity_log() {
    let Some(h) = harness().await else { return };
    let store = h.store(5).await; // creates one product through the API
    let path = format!("/api/v1/admin/inventory/{}/adjust", store.variant);
    let (status, _, _) = h
        .call(
            "POST",
            &store.host,
            &path,
            Some(&store.cookie),
            Some(json!({ "delta": 3, "reason": "restock" })),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    let (status, log, _) = h
        .call("GET", &store.host, "/api/v1/admin/activity", Some(&store.cookie), None)
        .await;
    assert_eq!(status, StatusCode::OK);
    let actions: Vec<&str> = log["items"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|e| e["action"].as_str())
        .collect();
    assert_eq!(actions, ["inventory.adjust", "product.create"], "newest first");
    assert_eq!(log["items"][0]["data"]["delta"], 3);
}

impl Harness {
    /// Raw HTML page (storefront) as text.
    async fn page(&self, host: &str, path: &str, cookie: Option<&str>) -> (StatusCode, String) {
        let mut request = Request::get(path).header(header::HOST, host);
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        let response = self.app.clone().oneshot(request.body(Body::empty()).unwrap()).await.unwrap();
        let status = response.status();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, String::from_utf8_lossy(&bytes).into_owned())
    }
}

#[tokio::test]
async fn studio_design_drafts_publish_and_templates() {
    let Some(h) = harness().await else {
        return eprintln!("TEST_DATABASE_URL not set; skipped");
    };
    let store = h.store(5).await;
    let cookie = Some(store.cookie.as_str());

    // The catalog is personalised and large enough to choose from.
    let (status, catalog, _) = h.call("GET", &store.host, "/api/v1/admin/studio/templates", cookie, None).await;
    assert_eq!(status, StatusCode::OK);
    let templates = catalog["templates"].as_array().unwrap();
    assert!(templates.len() >= 30);
    assert!(
        templates.iter().any(|t| t["sections"].to_string().contains("متجر اختبار")),
        "{{store}} is filled in"
    );

    // Studio state always carries a complete theme.
    let (_, studio, _) = h.call("GET", &store.host, "/api/v1/admin/studio", cookie, None).await;
    assert!(studio["draft"]["theme"]["colors"]["primary"].is_string());
    let version = studio["version"].as_i64().unwrap();

    // Draft with a dark theme, an unknown style value and a hidden section.
    let draft = json!({
        "theme": { "colors": { "primary": "#C9A44C", "accent": "#8C6D2C", "background": "#121212", "foreground": "#F5F1E8" },
                   "font": "amiri", "buttons": "square", "productColumns": 3, "header": "evil" },
        "sections": [
            { "id": "a", "type": "hero", "variant": "cover", "style": { "bg": "url(x)" }, "props": { "title": "عنوان القالب" } },
            { "id": "b", "type": "stats", "props": { "items": [{ "value": "+٥٠٠", "label": "زبون" }] } },
            { "id": "c", "type": "text", "style": { "hidden": true }, "props": { "title": "مخفي عن الزوار" } }
        ]
    });
    let (status, saved, _) = h
        .call(
            "PUT",
            &store.host,
            "/api/v1/admin/studio/draft",
            cookie,
            Some(json!({ "layout": draft, "version": version })),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["draft"]["theme"]["header"], "pill", "unknown values fall back to defaults");
    assert_eq!(saved["draft"]["sections"][0]["style"]["bg"], "none");
    let (status, bad, _) = h
        .call(
            "PUT",
            &store.host,
            "/api/v1/admin/studio/draft",
            cookie,
            Some(json!({ "layout": { "sections": [{ "id": "x", "type": "script", "props": {} }] }, "version": saved["version"] })),
        )
        .await;
    assert!(status.is_client_error() && bad["error"]["field"] == "layout", "{bad}");

    // Draft preview shows the hidden section (dimmed); visitors still see the old page.
    let (_, preview) = h.page(&store.host, "/?preview=draft", cookie).await;
    assert!(preview.contains("عنوان القالب") && preview.contains("مخفي عن الزوار") && preview.contains("is-dark"));
    let (_, public) = h.page(&store.host, "/", None).await;
    assert!(!public.contains("عنوان القالب"));
    let (_, anonymous_preview) = h.page(&store.host, "/?preview=template:volt", None).await;
    assert!(
        !anonymous_preview.contains("أحدث التقنيات"),
        "template preview is for managers only"
    );

    // Publishing makes the design live on every storefront page.
    let (status, _, _) = h.call("POST", &store.host, "/api/v1/admin/studio/publish", cookie, None).await;
    assert_eq!(status, StatusCode::OK);
    let (_, home) = h.page(&store.host, "/", None).await;
    assert!(home.contains("عنوان القالب") && home.contains("+٥٠٠"));
    assert!(!home.contains("مخفي عن الزوار"), "hidden sections are not rendered for visitors");
    assert!(home.contains("is-dark") && home.contains("Amiri") && home.contains("cols-3"));
    let (_, products) = h.page(&store.host, "/products", None).await;
    assert!(
        products.contains("--primary:#C9A44C"),
        "published design applies beyond the home page"
    );

    // Saving settings afterwards keeps the published design.
    let (_, settings, _) = h.call("GET", &store.host, "/api/v1/admin/settings", cookie, None).await;
    let (status, _, _) = h.call("PUT", &store.host, "/api/v1/admin/settings", cookie, Some(settings)).await;
    assert_eq!(status, StatusCode::OK);
    let (_, products) = h.page(&store.host, "/products", None).await;
    assert!(products.contains("--primary:#C9A44C"));

    // eWAY instalments (demo) appear at checkout only when the merchant turns them on.
    let (_, checkout) = h.page(&store.host, "/checkout", None).await;
    assert!(!checkout.contains("data-paym"));
    let (_, mut settings, _) = h.call("GET", &store.host, "/api/v1/admin/settings", cookie, None).await;
    settings["eway"] = json!({ "enabled": true });
    let (status, saved, _) = h.call("PUT", &store.host, "/api/v1/admin/settings", cookie, Some(settings)).await;
    assert_eq!((status, saved["eway"]["enabled"].as_bool()), (StatusCode::OK, Some(true)));
    let (_, checkout) = h.page(&store.host, "/checkout", None).await;
    assert!(checkout.contains("data-paym") && checkout.contains("قسّطها مع eWAY"));

    // A template preview renders with the manager's session.
    let (_, tpl) = h.page(&store.host, "/?preview=template:volt", cookie).await;
    assert!(tpl.contains("أحدث التقنيات في متجر اختبار"));
}
