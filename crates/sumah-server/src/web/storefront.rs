use super::{money, not_found_page, platform, render, Shell};
use crate::{
    api::shop::tracking_data,
    auth::{Auth, Role},
    commerce::catalog::{self, ProductCard, CARD_GROUP, CARD_SELECT},
    db,
    error::AppResult,
    state::AppState,
    tenancy::{resolve_scope, Scope, Store, Tenant},
};
use askama::Template;
use axum::{
    body::Body,
    extract::{FromRequestParts, Path, Query, State},
    http::{header, request::Parts, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::Value;
use sumah_domain::{iraq::GOVERNORATES, OrderStatus};
use uuid::Uuid;

pub struct Card {
    pub title: String,
    pub href: String,
    pub image: Option<String>,
    pub price: String,
    pub compare: Option<String>,
    pub in_stock: bool,
}

fn card(store: &Store, p: &ProductCard) -> Card {
    let price = if p.price_min == p.price_max {
        money(p.price_min, store)
    } else {
        format!("من {}", money(p.price_min, store))
    };
    Card {
        title: p.title.clone(),
        href: format!("/p/{}", p.slug),
        image: p.image.clone(),
        price,
        compare: p.compare_at.filter(|c| *c > p.price_min).map(|c| money(c, store)),
        in_stock: p.total_stock > 0,
    }
}

pub struct CategoryLink {
    pub name: String,
    pub href: String,
    pub image: Option<String>,
}

/// One home-page section, ready to render. Props stay as data; the template reads them
/// through the escaping/whitelisting accessors below.
pub struct SectionOut {
    pub id: String,
    pub kind: String,
    pub variant: String,
    pub class: String,
    props: Value,
    pub cards: Vec<Card>,
    pub cats: Vec<CategoryLink>,
    pub more_href: String,
    pub video_id: Option<String>,
    pub ends_at: String,
}

/// A repeated item inside a section (feature, slide, question, …).
pub struct Item(Value);

impl Item {
    pub fn t(&self, key: &str) -> String {
        s(&self.0, key)
    }
    pub fn img(&self, key: &str) -> Option<String> {
        safe_image(&s(&self.0, key))
    }
    pub fn href(&self, key: &str) -> String {
        safe_href(&s(&self.0, key))
    }
    pub fn has(&self, key: &str) -> bool {
        !s(&self.0, key).is_empty()
    }
    /// 1..=5 stars (testimonials); 0 when unset.
    pub fn stars(&self) -> usize {
        self.0["rating"].as_i64().unwrap_or(0).clamp(0, 5) as usize
    }
    pub fn icon(&self) -> String {
        icon(&s(&self.0, "icon"))
    }
}

const ICONS: [&str; 24] = [
    "truck", "shield", "cash", "star", "clock", "phone", "chat", "pin", "tag", "gift", "heart", "leaf", "sparkle", "return", "award",
    "users", "percent", "check", "box", "home", "lock", "calendar", "store", "flag",
];

fn icon(name: &str) -> String {
    if ICONS.contains(&name) { name } else { "star" }.to_string()
}

impl SectionOut {
    pub fn t(&self, key: &str) -> String {
        s(&self.props, key)
    }
    pub fn has(&self, key: &str) -> bool {
        !s(&self.props, key).is_empty()
    }
    /// The prop exists at all (even empty) — distinguishes "cleared" from "never set".
    pub fn defined(&self, key: &str) -> bool {
        self.props.get(key).is_some()
    }
    pub fn img(&self, key: &str) -> Option<String> {
        safe_image(&s(&self.props, key))
    }
    pub fn href(&self, key: &str) -> String {
        safe_href(&s(&self.props, key))
    }
    pub fn flag(&self, key: &str) -> bool {
        self.props[key].as_bool().unwrap_or(false)
    }
    /// Small whitelisted numbers (columns, overlay strength): clamped to `lo..=hi`.
    pub fn n(&self, key: &str, default: i64, lo: i64, hi: i64) -> i64 {
        self.props[key].as_i64().unwrap_or(default).clamp(lo, hi)
    }
    pub fn is(&self, variant: &str) -> bool {
        self.variant == variant
    }
    pub fn items(&self) -> Vec<Item> {
        self.props["items"]
            .as_array()
            .map(|a| a.iter().take(24).filter(|v| v.is_object()).cloned().map(Item).collect())
            .unwrap_or_default()
    }
}

/// YouTube video id from a watch / share / shorts / embed URL.
fn youtube_id(url: &str) -> Option<String> {
    let url = url.trim();
    let rest = [
        "youtu.be/",
        "youtube.com/watch?v=",
        "youtube.com/shorts/",
        "youtube.com/embed/",
        "youtube-nocookie.com/embed/",
    ]
    .iter()
    .find_map(|p| url.find(p).map(|i| &url[i + p.len()..]))?;
    let id: String = rest
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    (id.len() == 11).then_some(id)
}

/// `YYYY-MM-DDTHH:MM` (local store time) or empty.
fn safe_datetime(value: &str) -> String {
    let ok = (16..=19).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_digit() || b == b'-' || b == b':' || b == b'T');
    if ok {
        value.to_string()
    } else {
        String::new()
    }
}

fn s(props: &Value, key: &str) -> String {
    props[key].as_str().unwrap_or_default().trim().to_string()
}

fn safe_href(href: &str) -> String {
    if href.starts_with('/') && !href.starts_with("//") || href.starts_with("https://") {
        href.to_string()
    } else {
        "/products".to_string()
    }
}

fn safe_image(url: &str) -> Option<String> {
    (url.starts_with("/media/") || url.starts_with("/static/") || url.starts_with("https://")).then(|| url.to_string())
}

async fn categories(tx: &mut db::Tx, store: &Store) -> AppResult<Vec<CategoryLink>> {
    let rows: Vec<(String, String, Option<String>)> = sqlx::query_as(
        "SELECT c.name, c.slug, coalesce(c.image, (SELECT p.images->>0 FROM products p WHERE p.category_id = c.id AND p.status = 'active' ORDER BY p.created_at DESC LIMIT 1))
           FROM categories c WHERE c.store_id = $1 AND NOT c.hidden
            AND EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id AND p.status = 'active') ORDER BY c.position, c.name",
    )
    .bind(store.id)
    .fetch_all(&mut **tx)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(name, slug, image)| CategoryLink {
            name,
            href: format!("/c/{slug}"),
            image,
        })
        .collect())
}

const VISIBLE: &str = " WHERE p.store_id = $1 AND p.status = 'active' AND (p.category_id IS NULL OR NOT EXISTS (SELECT 1 FROM categories hc WHERE hc.id = p.category_id AND hc.hidden))";

async fn product_cards(
    tx: &mut db::Tx,
    store: &Store,
    extra: &str,
    order: &str,
    limit: i64,
    bind: Option<Uuid>,
    q: Option<&str>,
) -> AppResult<Vec<Card>> {
    let sql = format!("{CARD_SELECT}{VISIBLE}{extra}{CARD_GROUP} ORDER BY {order} LIMIT $2");
    let mut query = sqlx::query_as::<_, ProductCard>(&sql).bind(store.id).bind(limit);
    if let Some(id) = bind {
        query = query.bind(id);
    }
    if let Some(q) = q {
        query = query.bind(q.to_string());
    }
    let rows = query.fetch_all(&mut **tx).await?;
    Ok(rows.iter().map(|p| card(store, p)).collect())
}

async fn build_sections(tx: &mut db::Tx, store: &Store, layout: &Value, preview: bool) -> AppResult<Vec<SectionOut>> {
    let mut out = Vec::new();
    for section in layout["sections"].as_array().cloned().unwrap_or_default() {
        let kind = section["type"].as_str().unwrap_or_default().to_string();
        let Some(variants) = crate::design::section_variants(&kind) else {
            continue;
        };
        let style = &section["style"];
        let hidden = style["hidden"].as_bool() == Some(true);
        if hidden && !preview {
            continue;
        }
        let props = section["props"].clone();
        // Layouts saved before variants existed: hero `align: center` meant the centered hero.
        let variant = match section["variant"].as_str().filter(|v| variants.contains(v)) {
            Some(v) => v.to_string(),
            None if kind == "hero" && s(&props, "align") == "center" => "centered".into(),
            None => variants[0].to_string(),
        };
        let mut class = crate::design::section_class(style);
        if hidden {
            class.push_str(" is-hidden");
        }
        let mut sec = SectionOut {
            id: section["id"].as_str().unwrap_or_default().chars().take(64).collect(),
            kind,
            variant,
            class,
            cards: Vec::new(),
            cats: Vec::new(),
            more_href: "/products".into(),
            video_id: None,
            ends_at: String::new(),
            props,
        };
        match sec.kind.as_str() {
            "categories" => {
                let limit = sec.n("limit", 12, 1, 24) as usize;
                sec.cats = categories(tx, store).await?.into_iter().take(limit).collect();
            }
            "products" => {
                let limit = sec.n("limit", 8, 1, 24);
                let category = sec.props["categoryId"].as_str().and_then(|c| Uuid::parse_str(c).ok());
                sec.cards = match (sec.t("source").as_str(), category) {
                    ("category", Some(id)) => product_cards(tx, store, " AND p.category_id = $3", "p.created_at DESC", limit, Some(id), None).await?,
                    ("sale", _) => {
                        product_cards(
                            tx,
                            store,
                            " AND EXISTS (SELECT 1 FROM variants sv WHERE sv.product_id = p.id AND sv.compare_at_price > sv.price)",
                            "p.created_at DESC",
                            limit,
                            None,
                            None,
                        )
                        .await?
                    }
                    ("best", _) => {
                        product_cards(
                            tx,
                            store,
                            "",
                            "(SELECT coalesce(sum(ol.quantity),0) FROM order_lines ol WHERE ol.store_id = p.store_id AND ol.product_id = p.id) DESC, p.created_at DESC",
                            limit,
                            None,
                            None,
                        )
                        .await?
                    }
                    _ => product_cards(tx, store, "", "p.created_at DESC", limit, None, None).await?,
                };
            }
            "video" => sec.video_id = youtube_id(&sec.t("url")),
            "offer" => sec.ends_at = safe_datetime(&sec.t("endsAt")),
            _ => {}
        }
        out.push(sec);
    }
    Ok(out)
}

#[derive(Template)]
#[template(path = "home.html")]
struct HomePage {
    shell: Shell,
    sections: Vec<SectionOut>,
    preview: bool,
    template_preview: bool,
}

#[derive(Deserialize)]
pub struct HomeQuery {
    preview: Option<String>,
}

pub async fn home(State(state): State<AppState>, mut parts: Parts, Query(q): Query<HomeQuery>) -> AppResult<Response> {
    let store = match resolve_scope(&state, &parts).await? {
        Scope::Platform => return platform::landing(&state, &parts).await,
        Scope::Store(store) => store,
    };
    if store.status == "suspended" {
        return Ok(suspended());
    }
    // `?preview=draft` (the Studio draft) and `?preview=template:<id>` are for managers only.
    let wanted = q.preview.as_deref().unwrap_or_default();
    let preview = !wanted.is_empty()
        && Auth::from_request_parts(&mut parts, &state)
            .await
            .is_ok_and(|auth| auth.role >= Role::Manager && auth.store.id == store.id);
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let (draft, published): (Value, Option<Value>) = sqlx::query_as("SELECT draft, published FROM storefront_layouts WHERE store_id = $1")
        .bind(store.id)
        .fetch_one(&mut *tx)
        .await?;
    let template = wanted
        .strip_prefix("template:")
        .filter(|_| preview)
        .and_then(|id| crate::design::template_layout(id, &store.name));
    let template_preview = template.is_some();
    let (layout, theme) = match (preview, template) {
        (true, Some(layout)) => {
            let theme = layout["theme"].clone();
            (layout, Some(theme))
        }
        (true, None) if wanted == "draft" => {
            let theme = draft["theme"].is_object().then(|| draft["theme"].clone());
            (draft, theme)
        }
        _ => (published.unwrap_or_else(|| serde_json::json!({ "sections": [] })), None),
    };
    let sections = build_sections(&mut tx, &store, &layout, preview).await?;
    tx.commit().await?;
    let mut shell = Shell::of(&store);
    if let Some(theme) = theme {
        shell.apply_theme(&theme);
    }
    Ok(render(HomePage {
        shell,
        sections,
        preview,
        template_preview,
    }))
}

fn suspended() -> Response {
    let page = super::MessagePage {
        v: super::asset_version(),
        title: "المتجر متوقف مؤقتاً".into(),
        body: "يرجى المحاولة لاحقاً.".into(),
    };
    (StatusCode::SERVICE_UNAVAILABLE, render(page)).into_response()
}

#[derive(Template)]
#[template(path = "products.html")]
struct ProductsPage {
    shell: Shell,
    heading: String,
    categories: Vec<CategoryLink>,
    active: String,
    q: String,
    sort: String,
    items: Vec<Card>,
}

#[derive(Deserialize)]
pub struct ListQuery {
    q: Option<String>,
    sort: Option<String>,
}

fn sort_clause(sort: &str) -> &'static str {
    match sort {
        "price_asc" => "price_min ASC",
        "price_desc" => "price_min DESC",
        _ => "p.created_at DESC",
    }
}

pub async fn products(State(state): State<AppState>, Tenant(store): Tenant, Query(q): Query<ListQuery>) -> AppResult<Response> {
    listing(state, store, None, q).await
}

pub async fn category(
    State(state): State<AppState>,
    Tenant(store): Tenant,
    Path(slug): Path<String>,
    Query(q): Query<ListQuery>,
) -> AppResult<Response> {
    listing(state, store, Some(slug), q).await
}

async fn listing(state: AppState, store: std::sync::Arc<Store>, slug: Option<String>, q: ListQuery) -> AppResult<Response> {
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let sort = q.sort.unwrap_or_default();
    let search = q.q.map(|s| s.trim().chars().take(80).collect::<String>()).filter(|s| !s.is_empty());
    let mut heading = "كل المنتجات".to_string();
    let mut category_id = None;
    if let Some(slug) = &slug {
        let found: Option<(Uuid, String)> =
            sqlx::query_as("SELECT id, name FROM categories WHERE store_id = $1 AND slug = $2 AND NOT hidden")
                .bind(store.id)
                .bind(slug)
                .fetch_optional(&mut *tx)
                .await?;
        match found {
            Some((id, name)) => {
                category_id = Some(id);
                heading = name;
            }
            None => return Ok(not_found_page()),
        }
    }
    let (extra, bind_q) = match (&category_id, &search) {
        (Some(_), Some(_)) => (" AND p.category_id = $3 AND p.title ILIKE '%' || $4 || '%'", true),
        (Some(_), None) => (" AND p.category_id = $3", false),
        (None, Some(_)) => (" AND p.title ILIKE '%' || $3 || '%'", true),
        (None, None) => ("", false),
    };
    let items = product_cards(
        &mut tx,
        &store,
        extra,
        sort_clause(&sort),
        120,
        category_id,
        if bind_q { search.as_deref() } else { None },
    )
    .await?;
    let categories = categories(&mut tx, &store).await?;
    tx.commit().await?;
    if let Some(q) = &search {
        heading = format!("نتائج البحث عن «{q}»");
    }
    Ok(render(ProductsPage {
        shell: Shell::of(&store),
        heading,
        categories,
        active: slug.map(|s| format!("/c/{s}")).unwrap_or_else(|| "/products".into()),
        q: search.unwrap_or_default(),
        sort,
        items,
    }))
}

#[derive(Template)]
#[template(path = "product.html")]
struct ProductPage {
    shell: Shell,
    title: String,
    description: String,
    images: Vec<String>,
    category: Option<CategoryLink>,
    options: Vec<(String, Vec<String>)>,
    price: String,
    compare: Option<String>,
    data_json: String,
    related: Vec<Card>,
}

pub async fn product(State(state): State<AppState>, Tenant(store): Tenant, Path(slug): Path<String>) -> AppResult<Response> {
    let mut tx = db::tenant_tx(&state.pool, store.id).await?;
    let row: Option<(Uuid, String, String, Value, Value, Option<Uuid>)> = sqlx::query_as(
        "SELECT id, title, description, images, options, category_id FROM products WHERE store_id = $1 AND slug = $2 AND status = 'active'",
    )
    .bind(store.id)
    .bind(&slug)
    .fetch_optional(&mut *tx)
    .await?;
    let Some((id, title, description, images, options, category_id)) = row else {
        tx.commit().await?;
        return Ok(not_found_page());
    };
    let variants = catalog::variants_of(&mut tx, store.id, id).await?;
    let category = match category_id {
        Some(cid) => {
            sqlx::query_as::<_, (String, String)>("SELECT name, slug FROM categories WHERE id = $1 AND store_id = $2 AND NOT hidden")
                .bind(cid)
                .bind(store.id)
                .fetch_optional(&mut *tx)
                .await?
                .map(|(name, slug)| CategoryLink {
                    name,
                    href: format!("/c/{slug}"),
                    image: None,
                })
        }
        None => None,
    };
    let related = match category_id {
        Some(cid) => product_cards(&mut tx, &store, " AND p.category_id = $3", "p.created_at DESC", 5, Some(cid), None)
            .await?
            .into_iter()
            .filter(|c| c.href != format!("/p/{slug}"))
            .take(4)
            .collect(),
        None => Vec::new(),
    };
    tx.commit().await?;
    let first = variants.iter().find(|v| v.available > 0).or(variants.first());
    let data: Vec<Value> = variants
        .iter()
        .map(|v| {
            serde_json::json!({
                "id": v.id, "values": v.option_values, "price": money(v.price, &store),
                "compare": v.compare_at_price.filter(|c| *c > v.price).map(|c| money(c, &store)), "available": v.available,
            })
        })
        .collect();
    let options: Vec<(String, Vec<String>)> = options
        .as_array()
        .cloned()
        .unwrap_or_default()
        .iter()
        .map(|o| {
            (
                o["name"].as_str().unwrap_or_default().to_string(),
                o["values"]
                    .as_array()
                    .cloned()
                    .unwrap_or_default()
                    .iter()
                    .filter_map(|v| v.as_str().map(String::from))
                    .collect(),
            )
        })
        .collect();
    let data_json = serde_json::json!({ "variants": data, "title": title, "image": images.get(0) })
        .to_string()
        .replace('<', "\\u003c");
    Ok(render(ProductPage {
        shell: Shell::of(&store),
        description,
        images: images
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|i| i.as_str().and_then(safe_image))
            .collect(),
        category,
        options,
        price: first.map(|v| money(v.price, &store)).unwrap_or_default(),
        compare: first
            .and_then(|v| v.compare_at_price.filter(|c| *c > v.price))
            .map(|c| money(c, &store)),
        data_json,
        related,
        title,
    }))
}

#[derive(Template)]
#[template(path = "checkout.html")]
struct CheckoutPage {
    shell: Shell,
    governorates: Vec<&'static str>,
}

pub async fn checkout(Tenant(store): Tenant) -> Response {
    render(CheckoutPage {
        shell: Shell::of(&store),
        governorates: GOVERNORATES.to_vec(),
    })
}

#[derive(Template)]
#[template(path = "track.html")]
struct TrackPage {
    shell: Shell,
    number: i64,
    status_label: String,
    /// (label, reached, date, icon, is_current)
    steps: Vec<(String, bool, String, &'static str, bool)>,
    terminal: Option<String>,
    headline: String,
    /// Fraction of the tracker line that is filled (0–1), as a CSS number.
    progress: String,
    governorate: String,
    created: String,
    lines: Vec<(String, i64)>,
    total: String,
}

pub async fn track(State(state): State<AppState>, Tenant(store): Tenant, Path(public_id): Path<String>) -> AppResult<Response> {
    let Ok(data) = tracking_data(&state, store.id, &public_id).await else {
        return Ok(not_found_page());
    };
    let status = OrderStatus::parse(data["status"].as_str().unwrap_or_default()).unwrap_or(OrderStatus::Pending);
    let flow = [
        OrderStatus::Pending,
        OrderStatus::Confirmed,
        OrderStatus::Preparing,
        OrderStatus::Ready,
        OrderStatus::OutForDelivery,
        OrderStatus::Delivered,
    ];
    let events = data["events"].as_array().cloned().unwrap_or_default();
    let reached = |s: OrderStatus| {
        events
            .iter()
            .find(|e| e["toStatus"] == s.as_str())
            .and_then(|e| e["createdAt"].as_str())
            .map(|d| d.chars().take(10).collect::<String>())
    };
    let position = flow.iter().position(|s| *s == status);
    let steps = flow
        .iter()
        .enumerate()
        .map(|(i, s)| {
            (
                s.label_ar().to_string(),
                position.is_some_and(|p| i <= p),
                reached(*s).unwrap_or_default(),
                ["clock", "check", "box", "ready", "truck", "flag"][i],
                position == Some(i),
            )
        })
        .collect();
    let lines = data["lines"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .iter()
        .map(|l| {
            (
                format!(
                    "{} {}",
                    l["productTitle"].as_str().unwrap_or(""),
                    l["variantTitle"].as_str().unwrap_or("")
                )
                .trim()
                .to_string(),
                l["quantity"].as_i64().unwrap_or(0),
            )
        })
        .collect();
    Ok(render(TrackPage {
        shell: Shell::of(&store),
        number: data["number"].as_i64().unwrap_or(0),
        status_label: status.label_ar().to_string(),
        steps,
        terminal: position.is_none().then(|| status.label_ar().to_string()),
        headline: match status {
            OrderStatus::Pending => "استلمنا طلبك — بانتظار التأكيد",
            OrderStatus::Confirmed => "تم تأكيد طلبك",
            OrderStatus::Preparing => "نجهّز طلبك الآن",
            OrderStatus::Ready => "طلبك جاهز للتسليم للمندوب",
            OrderStatus::OutForDelivery => "طلبك في الطريق إليك",
            OrderStatus::Delivered => "تم تسليم طلبك",
            OrderStatus::Cancelled | OrderStatus::Rejected => "تم إلغاء هذا الطلب",
            OrderStatus::Returned => "تم إرجاع هذا الطلب",
        }
        .to_string(),
        progress: format!("{:.2}", position.unwrap_or(0) as f32 / 5.0),
        governorate: data["governorate"].as_str().unwrap_or_default().to_string(),
        created: data["createdAt"].as_str().unwrap_or_default().chars().take(10).collect(),
        lines,
        total: money(data["total"].as_i64().unwrap_or(0), &store),
    }))
}

/// Tenant media: `/media/<uuid>.<ext>` resolved inside the current store's folder only.
pub async fn media(State(state): State<AppState>, Tenant(store): Tenant, Path(file): Path<String>) -> Response {
    let valid = file.len() <= 48
        && file
            .split_once('.')
            .is_some_and(|(id, ext)| Uuid::parse_str(id).is_ok() && ["png", "jpg", "webp"].contains(&ext));
    if !valid {
        return StatusCode::NOT_FOUND.into_response();
    }
    let path = state.config.media_dir.join(store.id.to_string()).join(&file);
    match tokio::fs::read(&path).await {
        Ok(bytes) => {
            let content_type = match file.rsplit('.').next() {
                Some("png") => "image/png",
                Some("webp") => "image/webp",
                _ => "image/jpeg",
            };
            (
                [
                    (header::CONTENT_TYPE, content_type),
                    (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
                ],
                Body::from(bytes),
            )
                .into_response()
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

#[derive(Deserialize)]
pub struct LegacyTrackQuery {
    q: Option<String>,
}

/// Old SUMAH Store tracking links were `/track?q=<order id>`; imported orders keep that id.
pub async fn legacy_track(Query(query): Query<LegacyTrackQuery>) -> Response {
    match query
        .q
        .filter(|q| !q.is_empty() && q.len() <= 40 && q.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
    {
        Some(id) => axum::response::Redirect::permanent(&format!("/track/{id}")).into_response(),
        None => not_found_page(),
    }
}
