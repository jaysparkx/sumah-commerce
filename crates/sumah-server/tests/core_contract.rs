//! Black-box contract test against a running SUMAH Core (Sumah-Platform) and a running
//! `sumah serve` configured as a managed store. Skipped unless `CORE_E2E=1`, so CI never
//! needs Core. See the "Core integration (local E2E)" runbook for how to start both.
//!
//! Environment:
//!   CORE_E2E=1
//!   CORE_E2E_CORE   Core API origin         (default http://127.0.0.1:4000)
//!   CORE_E2E_STORE  store server origin     (default http://127.0.0.1:8095)
//!   CORE_E2E_PORT   public port of the store hosts (default: port of CORE_E2E_STORE)
//!   SUMAH_TEST_USERNAME / SUMAH_TEST_PASSWORD   Core platform admin (synthetic)
//!   SUMAH_WORKSPACE_PROVISION_KEY, SUMAH_DOMAIN_RESOLUTION_KEY,
//!   SUMAH_STORE_IDENTITY_KEY, SUMAH_STORE_SUMMARY_KEY   the same keys both sides use
//!
//! Every run creates a new synthetic organization in Core (Core has no delete); run it
//! against a dedicated development database only. It takes about a minute because the
//! store caches Core's domain decision for 15 seconds.

use reqwest::{header, redirect, Client, Method, StatusCode};
use serde_json::{json, Value};
use std::{collections::BTreeSet, env, time::Duration};
use uuid::Uuid;

struct Ctx {
    http: Client,
    core: String,
    store: String,
    port: String,
    admin: String,
}

struct Reply {
    status: StatusCode,
    body: Value,
    location: Option<String>,
    cookies: Vec<String>,
}

fn var(name: &str, default: &str) -> String {
    env::var(name).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_string())
}

fn key(name: &str) -> String {
    let value = env::var(name).unwrap_or_else(|_| panic!("{name} is required for CORE_E2E"));
    assert!(
        value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit()),
        "{name} must be 64 hex characters"
    );
    value
}

/// `name=value` of a Set-Cookie header with the given cookie name.
fn cookie(reply: &Reply, name: &str) -> Option<String> {
    reply
        .cookies
        .iter()
        .map(|c| c.split(';').next().unwrap_or_default().to_string())
        .find(|c| c.starts_with(&format!("{name}=")) && c.len() > name.len() + 1)
}

impl Ctx {
    async fn send(&self, request: reqwest::RequestBuilder) -> Reply {
        let response = request.send().await.expect("request");
        let status = response.status();
        let location = response
            .headers()
            .get(header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let cookies = response
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok().map(str::to_string))
            .collect();
        let text = response.text().await.unwrap_or_default();
        let body = serde_json::from_str(&text).unwrap_or(Value::String(text));
        Reply {
            status,
            body,
            location,
            cookies,
        }
    }

    async fn core(&self, method: Method, path: &str, body: Option<Value>) -> Reply {
        let mut request = self.http.request(method, format!("{}{path}", self.core)).bearer_auth(&self.admin);
        if let Some(body) = body {
            request = request.json(&body);
        }
        self.send(request).await
    }

    /// A request to the store server addressed to a virtual host (`slug.localhost`).
    async fn host(&self, method: Method, host: &str, path: &str, cookie: Option<&str>, body: Option<Value>) -> Reply {
        let mut request = self
            .http
            .request(method, format!("{}{path}", self.store))
            .header(header::HOST, format!("{host}:{}", self.port))
            .header("x-requested-with", "sumah");
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        if let Some(body) = body {
            request = request.json(&body);
        }
        self.send(request).await
    }

    /// Path + query of an absolute redirect, asserting it points at `host` on the store port.
    fn hop(&self, location: &str, host: &str) -> String {
        let prefix = format!("http://{host}:{}", self.port);
        location
            .strip_prefix(&prefix)
            .unwrap_or_else(|| panic!("redirect {location} should target {prefix}"))
            .to_string()
    }
}

async fn wait_for_cache() {
    // The store caches Core's domain decision (status, commerceAllowed, productLimit) for 15s.
    tokio::time::sleep(Duration::from_secs(16)).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn core_store_contract() {
    if env::var("CORE_E2E").as_deref() != Ok("1") {
        eprintln!("skipping: set CORE_E2E=1 with Core and a managed store server running");
        return;
    }
    let provision_key = key("SUMAH_WORKSPACE_PROVISION_KEY");
    let domain_key = key("SUMAH_DOMAIN_RESOLUTION_KEY");
    key("SUMAH_STORE_IDENTITY_KEY"); // used by the store server; checked here for a complete setup
    let summary_key = key("SUMAH_STORE_SUMMARY_KEY");
    let store = var("CORE_E2E_STORE", "http://127.0.0.1:8095");
    let port = var("CORE_E2E_PORT", store.rsplit(':').next().unwrap_or("8095"));
    let http = Client::builder()
        .redirect(redirect::Policy::none())
        .timeout(Duration::from_secs(10))
        .build()
        .unwrap();
    let mut ctx = Ctx {
        http,
        core: var("CORE_E2E_CORE", "http://127.0.0.1:4000"),
        store,
        port,
        admin: String::new(),
    };

    // 1. Core is up and migrated; platform admin signs in.
    let ready = ctx.send(ctx.http.get(format!("{}/health/ready", ctx.core))).await;
    assert_eq!(ready.status, StatusCode::OK, "Core /health/ready");
    let login = ctx
        .send(ctx.http.post(format!("{}/v1/login", ctx.core)).json(&json!({
            "username": env::var("SUMAH_TEST_USERNAME").expect("SUMAH_TEST_USERNAME"),
            "password": env::var("SUMAH_TEST_PASSWORD").expect("SUMAH_TEST_PASSWORD"),
        })))
        .await;
    assert_eq!(login.status, StatusCode::OK, "Core admin login");
    ctx.admin = login.body["token"].as_str().expect("admin token").to_string();

    // 2. Provisioning: Core creates the organization and calls POST /api/internal/v1/workspaces.
    let plans = ctx.core(Method::GET, "/v1/plans", None).await;
    let plan = plans
        .body
        .as_array()
        .and_then(|p| p.iter().find(|p| p["plan_id"] == "growth"))
        .expect("growth plan")["id"]
        .clone();
    let nonce = &Uuid::new_v4().simple().to_string()[..10];
    let slug = format!("e2e-{nonce}");
    let hostname = format!("{slug}.localhost");
    let password = format!("Fictional-{}", Uuid::new_v4().simple());
    let created = ctx
        .core(
            Method::POST,
            "/v1/organizations",
            Some(json!({
                "key": Uuid::new_v4(), "slug": slug, "name": "متجر عقد خيالي", "owner": "مالك خيالي",
                "phone": "+964000000000", "city": "بغداد", "sector": "اختبار", "modules": ["store"], "plan": plan,
                "members": [{ "username": slug, "display_name": "مالك خيالي", "phone": "", "role": "owner", "password": password }],
            })),
        )
        .await;
    assert_eq!(created.status, StatusCode::OK, "create organization: {}", created.body);
    let org = created.body["id"].as_str().unwrap().to_string();
    let workspace = &created.body["workspace"];
    assert_eq!(workspace["status"], "ready", "workspace provisioned on first attempt: {workspace}");
    assert_eq!(workspace["hostname"], hostname.as_str());
    let store_id = workspace["id"].as_str().unwrap().to_string();

    let provision = |key: Option<&str>, store: &str, organization: &str| {
        let mut request = ctx
            .http
            .post(format!("{}/api/internal/v1/workspaces", ctx.store))
            .header("idempotency-key", store)
            .json(&json!({ "storeId": store, "organizationId": organization, "hostname": hostname, "name": "متجر عقد خيالي", "template": "essential" }));
        if let Some(key) = key {
            request = request.bearer_auth(key);
        }
        request
    };
    let repeat = ctx.send(provision(Some(&provision_key), &store_id, &org)).await;
    assert_eq!(repeat.status, StatusCode::OK, "repeat provision is idempotent");
    assert_eq!(
        repeat.body,
        json!({ "storeId": store_id, "organizationId": org, "hostname": hostname, "status": "ready" })
    );
    let other = Uuid::new_v4().to_string();
    assert_eq!(
        ctx.send(provision(Some(&provision_key), &store_id, &other)).await.status,
        StatusCode::CONFLICT
    );
    assert_eq!(
        ctx.send(provision(Some(&provision_key), &other, &org)).await.status,
        StatusCode::CONFLICT
    );
    let rogue = ctx
        .send(
            ctx.http
                .post(format!("{}/api/internal/v1/workspaces", ctx.store))
                .header("content-type", "application/json")
                .body("{}"),
        )
        .await;
    assert_eq!(
        rogue.status,
        StatusCode::FORBIDDEN,
        "unauthenticated provision is 403 before parsing"
    );
    let retry = ctx
        .core(Method::POST, &format!("/v1/organizations/{org}/workspace/retry"), Some(json!({})))
        .await;
    assert_eq!(
        (retry.body["status"].clone(), retry.body["attempts"].clone()),
        (json!("ready"), json!(1))
    );

    // 3. Domain resolution: Core maps the host, the store serves it, unknown hosts 404.
    let resolved = ctx
        .send(
            ctx.http
                .get(format!("{}/internal/v1/domains", ctx.core))
                .query(&[("hostname", &hostname)])
                .bearer_auth(&domain_key),
        )
        .await;
    assert_eq!(resolved.body["id"], store_id.as_str());
    assert_eq!(resolved.body["commerceAllowed"], true);
    let home = ctx.host(Method::GET, &hostname, "/", None, None).await;
    assert_eq!(home.status, StatusCode::OK);
    assert!(home.body.as_str().unwrap_or_default().contains("متجر عقد خيالي"));
    assert_eq!(
        ctx.host(Method::GET, &format!("nope-{nonce}.localhost"), "/", None, None)
            .await
            .status,
        StatusCode::NOT_FOUND
    );

    // 4. Direct login on the store host with Core credentials.
    let credentials = json!({ "username": slug, "password": password });
    let wrong = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/auth/login",
            None,
            Some(json!({ "username": slug, "password": "wrong-password-1" })),
        )
        .await;
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    let direct = ctx
        .host(Method::POST, &hostname, "/api/v1/auth/login", None, Some(credentials.clone()))
        .await;
    assert_eq!(direct.status, StatusCode::OK, "direct login: {}", direct.body);
    assert_eq!(direct.body["role"], "owner");
    let session = cookie(&direct, "sumah_session").expect("session cookie");
    let me = ctx.host(Method::GET, &hostname, "/api/v1/auth/me", Some(&session), None).await;
    assert_eq!((me.status, me.body["store"]["id"].clone()), (StatusCode::OK, json!(store_id)));
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/api/v1/admin/dashboard", Some(&session), None)
            .await
            .status,
        StatusCode::OK
    );
    let logout = ctx.host(Method::POST, &hostname, "/api/v1/auth/logout", Some(&session), None).await;
    assert_eq!(logout.status, StatusCode::OK);
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/api/v1/auth/me", Some(&session), None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );

    // 5. Portal: platform login → /select → bridge start → authorize → callback → /admin/.
    let portal = ctx
        .host(Method::POST, "localhost", "/api/v1/platform/login", None, Some(credentials.clone()))
        .await;
    assert_eq!(portal.status, StatusCode::OK, "portal login: {}", portal.body);
    let portal_cookie = cookie(&portal, "sumah_portal").expect("portal cookie");
    assert_eq!(
        ctx.host(Method::POST, &hostname, "/api/v1/platform/login", None, Some(credentials.clone()))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    let select = ctx.host(Method::GET, "localhost", "/select", Some(&portal_cookie), None).await;
    let start_url = format!("http://{hostname}:{}/api/auth/bridge/start", ctx.port);
    assert!(
        select.body.as_str().unwrap_or_default().contains(&start_url),
        "/select lists the store"
    );
    let no_portal = ctx
        .host(
            Method::GET,
            "localhost",
            "/api/auth/bridge/authorize?hostname=x&state=x&challenge=x",
            None,
            None,
        )
        .await;
    assert_eq!(no_portal.location.as_deref(), Some("/#login"));
    let start = ctx.host(Method::GET, &hostname, "/api/auth/bridge/start", None, None).await;
    assert!(start.status.is_redirection());
    let bridge = cookie(&start, "sumah_bridge").expect("bridge cookie");
    let authorize_path = ctx.hop(start.location.as_deref().unwrap(), "localhost");
    let authorize = ctx
        .host(Method::GET, "localhost", &authorize_path, Some(&portal_cookie), None)
        .await;
    assert!(authorize.status.is_redirection(), "authorize: {}", authorize.body);
    let callback_path = ctx.hop(authorize.location.as_deref().unwrap(), &hostname);
    let forged = ctx
        .host(Method::GET, &hostname, &callback_path, Some("sumah_bridge=x.y"), None)
        .await;
    assert_eq!(forged.status, StatusCode::FORBIDDEN, "state mismatch is refused");
    let callback = ctx.host(Method::GET, &hostname, &callback_path, Some(&bridge), None).await;
    assert_eq!(callback.location.as_deref(), Some("/admin/"), "callback: {}", callback.body);
    let bridged = cookie(&callback, "sumah_session").expect("bridged session");
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/api/v1/auth/me", Some(&bridged), None)
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        ctx.host(Method::GET, &hostname, &callback_path, Some(&bridge), None).await.status,
        StatusCode::FORBIDDEN,
        "code is single-use"
    );

    // 6. Summaries in the exact strict shape Core validates, with a delivered order.
    let product = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/admin/products",
            Some(&bridged),
            Some(json!({ "title": "منتج خيالي", "status": "active", "variants": [{ "price": 25000, "initialStock": 10 }] })),
        )
        .await;
    assert_eq!(product.status, StatusCode::OK, "create product: {}", product.body);
    let variant = product.body["variants"][0]["id"].clone();
    let checkout = |phone: &str| {
        json!({ "customerName": "زبون خيالي", "phone": phone, "governorate": "بغداد", "address": "عنوان خيالي",
                "lines": [{ "variantId": variant, "quantity": 2 }], "idempotencyKey": Uuid::new_v4() })
    };
    let placed = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/store/checkout",
            None,
            Some(checkout("07700000001")),
        )
        .await;
    assert_eq!(placed.status, StatusCode::OK, "checkout: {}", placed.body);
    let orders = ctx.host(Method::GET, &hostname, "/api/v1/admin/orders", Some(&bridged), None).await;
    let order = orders.body["items"][0]["id"].as_str().unwrap().to_string();
    for to in ["confirmed", "preparing", "ready", "out_for_delivery", "delivered"] {
        let current = ctx
            .host(
                Method::GET,
                &hostname,
                &format!("/api/v1/admin/orders/{order}"),
                Some(&bridged),
                None,
            )
            .await;
        let version = current.body["version"].clone();
        let moved = ctx
            .host(
                Method::POST,
                &hostname,
                &format!("/api/v1/admin/orders/{order}/transition"),
                Some(&bridged),
                Some(json!({ "to": to, "version": version })),
            )
            .await;
        assert_eq!(moved.status, StatusCode::OK, "transition to {to}: {}", moved.body);
    }
    let summary = ctx
        .send(
            ctx.http
                .get(format!("{}/api/internal/v1/summaries", ctx.store))
                .query(&[("storeId", &store_id)])
                .bearer_auth(&summary_key),
        )
        .await;
    assert_eq!(summary.status, StatusCode::OK);
    let keys: BTreeSet<&str> = summary.body.as_object().unwrap().keys().map(String::as_str).collect();
    let expected: BTreeSet<&str> = [
        "storeId",
        "currency",
        "products",
        "orders",
        "completed",
        "customers",
        "completedOrderValue",
        "lowStock",
        "onboarded",
        "published",
        "asOf",
    ]
    .into();
    assert_eq!(keys, expected, "strict summary keys");
    assert!(
        summary.body["asOf"].as_str().unwrap().ends_with('Z'),
        "asOf must be UTC 'Z' for z.iso.datetime()"
    );
    let unauthorised = ctx
        .send(ctx.http.get(format!("{}/api/internal/v1/summaries?storeId={store_id}", ctx.store)))
        .await;
    assert_eq!(unauthorised.status, StatusCode::FORBIDDEN);
    let via_core = ctx
        .core(Method::GET, &format!("/v1/organizations/{org}/workspace/summary"), None)
        .await;
    assert_eq!(via_core.status, StatusCode::OK);
    let s = &via_core.body;
    assert_eq!(
        s["storeId"],
        store_id.as_str(),
        "Core accepted the summary (null means its zod schema rejected it): {s}"
    );
    assert_eq!(
        (
            s["products"].clone(),
            s["orders"].clone(),
            s["completed"].clone(),
            s["customers"].clone(),
            s["completedOrderValue"].clone()
        ),
        (json!(1), json!(1), json!(1), json!(1), json!(2 * 25000 + 5000)), // 2 × price + Baghdad delivery fee
    );
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let ranged = ctx
        .core(
            Method::GET,
            &format!("/v1/organizations/{org}/workspace/summary?from={today}&to={today}"),
            None,
        )
        .await;
    assert_eq!(ranged.body["orders"], 1, "UTC day range includes today's order: {}", ranged.body);

    // 7. Team proxy ↔ Core team-list/add/edit/remove.
    let listed = ctx.host(Method::GET, &hostname, "/api/v1/admin/team", Some(&bridged), None).await;
    assert_eq!(listed.body.as_array().map(Vec::len), Some(1));
    assert_eq!(listed.body[0]["role"], "owner");
    let owner_id = listed.body[0]["userId"].as_str().unwrap().to_string();
    let added = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/admin/team",
            Some(&bridged),
            Some(json!({ "name": "بائع خيالي", "username": format!("{slug}-sales"), "password": "Fictional-pass-1", "role": "sales" })),
        )
        .await;
    assert_eq!(added.status, StatusCode::OK, "team add: {}", added.body);
    assert_eq!(
        (added.body["username"].clone(), added.body["role"].clone()),
        (json!(format!("{slug}-sales")), json!("sales"))
    );
    let member = added.body["userId"].as_str().unwrap().to_string();
    let manager = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/admin/team",
            Some(&bridged),
            Some(json!({ "name": "مدير خيالي", "username": format!("{slug}-mgr"), "password": "Fictional-pass-2", "role": "manager" })),
        )
        .await;
    assert_eq!(manager.body["role"], "manager", "team add manager: {}", manager.body);
    let promoted = ctx
        .host(
            Method::PATCH,
            &hostname,
            &format!("/api/v1/admin/team/{member}"),
            Some(&bridged),
            Some(json!({ "role": "manager" })),
        )
        .await;
    assert_eq!(promoted.status, StatusCode::OK, "team edit: {}", promoted.body);
    let row = promoted
        .body
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["userId"] == member.as_str())
        .cloned()
        .unwrap();
    assert_eq!(
        (row["role"].clone(), row["name"].clone()),
        (json!("manager"), json!("بائع خيالي")),
        "name is kept"
    );
    let sales_login = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/auth/login",
            None,
            Some(json!({ "username": format!("{slug}-sales"), "password": "Fictional-pass-1" })),
        )
        .await;
    assert_eq!(sales_login.status, StatusCode::OK, "granted member signs in");
    assert_eq!(
        ctx.host(
            Method::PATCH,
            &hostname,
            &format!("/api/v1/admin/team/{owner_id}"),
            Some(&bridged),
            Some(json!({ "role": "sales" }))
        )
        .await
        .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        ctx.host(
            Method::DELETE,
            &hostname,
            &format!("/api/v1/admin/team/{member}"),
            Some(&bridged),
            None
        )
        .await
        .status,
        StatusCode::OK
    );
    let after = ctx.host(Method::GET, &hostname, "/api/v1/admin/team", Some(&bridged), None).await;
    assert!(
        !after.body.as_array().unwrap().iter().any(|m| m["userId"] == member.as_str()),
        "removed member is gone"
    );
    let sales_session = cookie(&sales_login, "sumah_session").unwrap();
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/api/v1/auth/me", Some(&sales_session), None)
            .await
            .status,
        StatusCode::UNAUTHORIZED,
        "revoked in Core"
    );

    // 8. Core entitlements: product limit and commerceAllowed.
    let quota = ctx
        .core(
            Method::PATCH,
            &format!("/v1/organizations/{org}/entitlements"),
            Some(json!({ "feature": "products", "quota": 1, "reason": "اختبار حد المنتجات" })),
        )
        .await;
    assert_eq!(quota.status, StatusCode::OK);
    wait_for_cache().await;
    let second = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/admin/products",
            Some(&bridged),
            Some(json!({ "title": "منتج ثان", "status": "active", "variants": [{ "price": 1000 }] })),
        )
        .await;
    assert_eq!(
        second.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "product limit from Core: {}",
        second.body
    );
    let subscription = |status: &str| json!({ "plan": plan, "status": status, "trial_until": null, "renew_at": null, "grace_until": null, "reason": "اختبار حالة الاشتراك" });
    let expired = ctx
        .core(
            Method::PATCH,
            &format!("/v1/organizations/{org}/subscription"),
            Some(subscription("expired")),
        )
        .await;
    assert_eq!(expired.status, StatusCode::OK);
    // Core's session check is per request: the admin session dies immediately.
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/api/v1/admin/dashboard", Some(&bridged), None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    wait_for_cache().await;
    let refused = ctx
        .host(
            Method::POST,
            &hostname,
            "/api/v1/store/checkout",
            None,
            Some(checkout("07700000002")),
        )
        .await;
    assert_eq!(
        refused.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "checkout refused without commerce: {}",
        refused.body
    );
    let staff = ctx
        .host(Method::POST, &hostname, "/api/v1/auth/login", None, Some(credentials.clone()))
        .await;
    assert_eq!(
        staff.status,
        StatusCode::UNAUTHORIZED,
        "no staff session (and so no staff orders) without a subscription"
    );
    ctx.core(
        Method::PATCH,
        &format!("/v1/organizations/{org}/subscription"),
        Some(subscription("active")),
    )
    .await;

    // Suspension in Core revokes store sessions and closes the storefront.
    let relogin = ctx
        .host(Method::POST, &hostname, "/api/v1/auth/login", None, Some(credentials.clone()))
        .await;
    assert_eq!(relogin.status, StatusCode::OK);
    let live = cookie(&relogin, "sumah_session").unwrap();
    let suspend = ctx
        .core(
            Method::PATCH,
            &format!("/v1/organizations/{org}/workspace/status"),
            Some(json!({ "status": "suspended", "reason": "اختبار تعليق الخدمة" })),
        )
        .await;
    assert_eq!(suspend.status, StatusCode::OK);
    let blocked = ctx
        .host(Method::GET, &hostname, "/api/v1/admin/dashboard", Some(&live), None)
        .await
        .status;
    assert!(
        matches!(blocked, StatusCode::UNAUTHORIZED | StatusCode::SERVICE_UNAVAILABLE),
        "suspended: {blocked}"
    );
    wait_for_cache().await;
    assert_eq!(
        ctx.host(Method::GET, &hostname, "/", None, None).await.status,
        StatusCode::SERVICE_UNAVAILABLE
    );
}
