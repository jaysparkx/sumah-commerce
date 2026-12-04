//! `sumah seed-demo`: two synthetic demo stores with catalog, stock, ~90 days of orders,
//! customers, promotions and expenses. Idempotent: existing demo stores are left alone.
//! All people and numbers are fictional.

use crate::{
    commerce::catalog::{self, ProductInput, ProductOption, VariantInput},
    db,
    error::AppResult,
    provision,
    state::AppState,
};
use chrono::{Duration, Utc};
use serde_json::json;
use sumah_domain::{iraq::GOVERNORATES, OrderStatus};
use uuid::Uuid;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        self.0 >> 33
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % ((hi - lo + 1) as u64)) as i64
    }
    fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        &items[(self.next() % items.len() as u64) as usize]
    }
    fn chance(&mut self, percent: u64) -> bool {
        self.next() % 100 < percent
    }
}

struct DemoProduct {
    title: &'static str,
    category: &'static str,
    image: &'static str,
    price: i64,
    cost: i64,
    stock: i32,
    options: Option<(&'static str, &'static [&'static str])>,
    description: &'static str,
}

const SIGNAL: &[DemoProduct] = &[
    DemoProduct {
        title: "آيفون 15 برو",
        category: "هواتف",
        image: "/static/demo/iphone.webp",
        price: 1_650_000,
        cost: 1_480_000,
        stock: 6,
        options: Some(("السعة", &["128GB", "256GB"])),
        description: "هاتف آيفون 15 برو أصلي مع ضمان سنة. شاشة 6.1 إنش وكاميرا احترافية.",
    },
    DemoProduct {
        title: "سماعة AirPods Pro",
        category: "صوتيات",
        image: "/static/demo/airpods.webp",
        price: 335_000,
        cost: 270_000,
        stock: 18,
        options: None,
        description: "عزل ضوضاء نشط وصوت محيطي، مع علبة شحن لاسلكي.",
    },
    DemoProduct {
        title: "نينتندو سويتش OLED",
        category: "ألعاب",
        image: "/static/demo/switch-console.webp",
        price: 520_000,
        cost: 445_000,
        stock: 7,
        options: None,
        description: "جهاز ألعاب محمول بشاشة OLED بحجم 7 إنش.",
    },
    DemoProduct {
        title: "إكس بوكس One S",
        category: "ألعاب",
        image: "/static/demo/xbox-one-s.webp",
        price: 390_000,
        cost: 330_000,
        stock: 4,
        options: None,
        description: "جهاز ألعاب منزلي بدقة 4K لتشغيل الفيديو.",
    },
    DemoProduct {
        title: "يد تحكم DualShock 4",
        category: "ألعاب",
        image: "/static/demo/dualshock.webp",
        price: 85_000,
        cost: 62_000,
        stock: 25,
        options: Some(("اللون", &["أسود", "أبيض", "أزرق"])),
        description: "يد تحكم لاسلكية مع لوحة لمس ومكبر صوت.",
    },
    DemoProduct {
        title: "يد تحكم Switch Pro",
        category: "ألعاب",
        image: "/static/demo/switch-pro-controller.webp",
        price: 95_000,
        cost: 70_000,
        stock: 12,
        options: None,
        description: "يد تحكم احترافية لأجهزة نينتندو سويتش.",
    },
    DemoProduct {
        title: "ماك بوك إير M3",
        category: "حواسيب وشاشات",
        image: "/static/demo/macbook.webp",
        price: 1_850_000,
        cost: 1_650_000,
        stock: 3,
        options: Some(("الذاكرة", &["8GB", "16GB"])),
        description: "حاسوب خفيف بمعالج M3 وبطارية تدوم طوال اليوم.",
    },
    DemoProduct {
        title: "شاشة ديل 27 إنش",
        category: "حواسيب وشاشات",
        image: "/static/demo/dell-monitor.webp",
        price: 310_000,
        cost: 255_000,
        stock: 9,
        options: None,
        description: "شاشة IPS بدقة QHD وزوايا رؤية واسعة.",
    },
    DemoProduct {
        title: "شاحن MagSafe",
        category: "إكسسوارات",
        image: "/static/demo/magsafe.webp",
        price: 65_000,
        cost: 41_000,
        stock: 2,
        options: None,
        description: "شاحن أصلي بقوة 60 واط.",
    },
];

const CRUMB: &[DemoProduct] = &[
    DemoProduct {
        title: "خبز العجين المخمّر",
        category: "المخبوزات",
        image: "",
        price: 6_500,
        cost: 2_500,
        stock: 40,
        options: None,
        description: "يخبز يومياً على دفعات صغيرة.",
    },
    DemoProduct {
        title: "بريوش بالزبدة",
        category: "المخبوزات",
        image: "",
        price: 4_000,
        cost: 1_500,
        stock: 60,
        options: Some(("الحجم", &["صغير", "عائلي"])),
        description: "بريوش طري بالزبدة الطبيعية.",
    },
    DemoProduct {
        title: "كرواسون بالشوكولاتة",
        category: "المعجنات",
        image: "",
        price: 2_500,
        cost: 900,
        stock: 80,
        options: None,
        description: "كرواسون فرنسي محشو بالشوكولاتة الداكنة.",
    },
    DemoProduct {
        title: "كعكة الجبن",
        category: "الحلويات",
        image: "",
        price: 18_000,
        cost: 8_000,
        stock: 10,
        options: Some(("النكهة", &["توت", "كراميل"])),
        description: "كعكة جبن كريمية على قاعدة بسكويت.",
    },
    DemoProduct {
        title: "كليجة عراقية (كيلو)",
        category: "الحلويات",
        image: "",
        price: 12_000,
        cost: 5_500,
        stock: 25,
        options: Some(("الحشوة", &["تمر", "جوز", "مشكّل"])),
        description: "كليجة بيتية بالهيل والسمسم.",
    },
];

const NAMES: &[&str] = &[
    "علي حسن",
    "زينب كاظم",
    "مصطفى جبار",
    "نور الهدى سعد",
    "حسين عباس",
    "سارة محمود",
    "أحمد فاضل",
    "مريم قاسم",
    "يوسف رعد",
    "فاطمة علي",
    "كرار ناظم",
    "رقية عماد",
    "عمر خالد",
    "دعاء ياسين",
    "حيدر صادق",
    "آية مهدي",
];
const AREAS: &[&str] = &[
    "حي الجامعة قرب الجامع",
    "شارع الصناعة بناية 12",
    "حي المنصور قرب المول",
    "الكرادة داخل زقاق 7",
    "حي العامل شارع 20",
];

pub async fn run(state: &AppState) -> anyhow::Result<()> {
    let password = std::env::var("SUMAH_DEMO_PASSWORD").ok().filter(|p| p.len() >= 8);
    seed_store(
        state,
        "signal",
        "إشارة",
        "إكسسوارات وأجهزة تقنية أصلية",
        "electronics",
        SIGNAL,
        password.as_deref(),
        11,
    )
    .await?;
    seed_store(
        state,
        "crumb",
        "مخبز السنبلة",
        "خبز ومعجنات طازجة كل يوم",
        "kitchen",
        CRUMB,
        password.as_deref(),
        29,
    )
    .await?;
    println!("Demo stores ready. With SUMAH_DEMO=1 use the \"دخول لوحة التحكم التجريبية\" button on the platform page.");
    Ok(())
}

#[allow(clippy::too_many_arguments)]
async fn seed_store(
    state: &AppState,
    slug: &str,
    name: &str,
    tagline: &str,
    template: &str,
    products: &[DemoProduct],
    password: Option<&str>,
    seed: u64,
) -> AppResult<()> {
    let hostname = state.config.store_hostname(slug);
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM stores WHERE slug = $1)")
        .bind(slug)
        .fetch_one(&state.pool)
        .await?;
    if exists {
        println!("{slug}: already present, skipped");
        return Ok(());
    }
    let store_id = Uuid::new_v4();
    provision::create_store(state, store_id, None, slug, &hostname, name, "IQD", false, template).await?;
    let generated;
    let password = match password {
        Some(p) => p,
        None => {
            generated = Uuid::new_v4().simple().to_string();
            &generated
        }
    };
    provision::add_member(
        state,
        store_id,
        &format!("مالك {name}"),
        &format!("{slug}-owner"),
        password,
        "owner",
    )
    .await?;
    provision::add_member(state, store_id, "مرتضى (مبيعات)", &format!("{slug}-sales"), password, "sales").await?;

    let mut settings = provision::default_settings(name, template);
    settings["tagline"] = json!(tagline);
    settings["description"] = json!(format!("{name} — {tagline}. الدفع عند الاستلام والتوصيل لجميع المحافظات."));
    settings["phone"] = json!("07701234567");
    settings["whatsapp"] = json!("07701234567");
    settings["address"] = json!("بغداد — الكرادة");
    settings["announcement"] = json!({ "enabled": true, "text": "توصيل مجاني داخل بغداد للطلبات فوق 100,000 د.ع" });
    settings["eway"] = json!({ "enabled": true });
    sqlx::query("UPDATE stores SET settings = $1 WHERE id = $2")
        .bind(&settings)
        .bind(store_id)
        .execute(&state.pool)
        .await?;
    let store = crate::tenancy::load_store_by_id(state, store_id)
        .await?
        .expect("store just created");

    let mut tx = db::tenant_tx(&state.pool, store_id).await?;
    let mut categories: Vec<(String, Uuid)> = Vec::new();
    for product in products {
        if !categories.iter().any(|(n, _)| n == product.category) {
            let id: Uuid = sqlx::query_scalar("INSERT INTO categories (store_id, name, slug, position) VALUES ($1,$2,$3,$4) RETURNING id")
                .bind(store_id)
                .bind(product.category)
                .bind(sumah_domain::text::slugify(product.category))
                .bind(categories.len() as i32)
                .fetch_one(&mut *tx)
                .await?;
            categories.push((product.category.to_string(), id));
        }
    }
    let mut variants: Vec<(Uuid, Uuid, Option<Uuid>, String, String, i64, i64, Option<String>)> = Vec::new();
    for product in products {
        let category_id = categories.iter().find(|(n, _)| n == product.category).map(|(_, id)| *id);
        let (options, variant_inputs) = match product.options {
            Some((option, values)) => (
                vec![ProductOption {
                    name: option.into(),
                    values: values.iter().map(|v| v.to_string()).collect(),
                }],
                values
                    .iter()
                    .enumerate()
                    .map(|(i, v)| VariantInput {
                        id: None,
                        sku: format!("{}-{}", slug.to_uppercase(), i + 1),
                        option_values: vec![v.to_string()],
                        price: product.price + (i as i64) * product.price / 10,
                        compare_at_price: None,
                        cost: product.cost + (i as i64) * product.cost / 10,
                        low_stock_threshold: 3,
                        initial_stock: Some(product.stock + 40),
                    })
                    .collect(),
            ),
            None => (
                vec![],
                vec![VariantInput {
                    id: None,
                    sku: String::new(),
                    option_values: vec![],
                    price: product.price,
                    compare_at_price: (product.stock < 5).then_some(product.price + product.price / 8),
                    cost: product.cost,
                    low_stock_threshold: 3,
                    initial_stock: Some(product.stock + 40),
                }],
            ),
        };
        let input = ProductInput {
            title: product.title.into(),
            slug: None,
            description: product.description.into(),
            status: "active".into(),
            category_id,
            images: if product.image.is_empty() {
                vec![]
            } else {
                vec![product.image.into()]
            },
            options,
            variants: variant_inputs,
        };
        let product_id = catalog::save_product(&mut tx, &store, None, input, "seed").await?;
        for v in catalog::variants_of(&mut tx, store_id, product_id).await? {
            variants.push((
                v.id,
                product_id,
                category_id,
                product.title.into(),
                v.title,
                v.price,
                v.cost,
                (!product.image.is_empty()).then(|| product.image.to_string()),
            ));
        }
    }

    sqlx::query("INSERT INTO promotions (store_id, name, code, kind, value, scope, min_subtotal) VALUES ($1,'خصم الافتتاح','WELCOME10','percent',10,'all',0)")
        .bind(store_id)
        .execute(&mut *tx)
        .await?;

    // ~90 days of orders. Stock is reduced for every non-released order, exactly as live checkout does.
    let mut rng = Rng(seed);
    let now = Utc::now();
    for n in 0..140 {
        let age_days = if n < 12 { rng.range(0, 2) } else { rng.range(0, 89) };
        let created = now - Duration::days(age_days) - Duration::minutes(rng.range(0, 600));
        let status = if age_days <= 1 {
            *rng.pick(&[
                OrderStatus::Pending,
                OrderStatus::Pending,
                OrderStatus::Confirmed,
                OrderStatus::Preparing,
                OrderStatus::Ready,
                OrderStatus::OutForDelivery,
            ])
        } else if rng.chance(8) {
            *rng.pick(&[OrderStatus::Cancelled, OrderStatus::Rejected, OrderStatus::Returned])
        } else {
            OrderStatus::Delivered
        };
        let name = rng.pick(NAMES).to_string();
        let phone = format!(
            "077{:08}",
            10_000_000 + (NAMES.iter().position(|x| *x == name).unwrap_or(0) as i64) * 1_234_567 % 89_999_999
        );
        let governorate = if rng.chance(60) { "بغداد" } else { *rng.pick(&GOVERNORATES) };
        let mut chosen: Vec<(usize, i32)> = Vec::new();
        for _ in 0..rng.range(1, 3) {
            let index = (rng.next() % variants.len() as u64) as usize;
            if !chosen.iter().any(|(i, _)| *i == index) {
                chosen.push((index, rng.range(1, 2) as i32));
            }
        }
        let subtotal: i64 = chosen.iter().map(|(i, q)| variants[*i].5 * i64::from(*q)).sum();
        let fee: i64 = sqlx::query_scalar("SELECT fee FROM delivery_zones WHERE store_id = $1 AND governorate = $2")
            .bind(store_id)
            .bind(governorate)
            .fetch_one(&mut *tx)
            .await?;
        let channel = if rng.chance(30) { "staff" } else { "web" };
        let customer_id: Uuid = sqlx::query_scalar(
            "INSERT INTO customers (store_id, name, phone, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (store_id, phone) DO UPDATE SET name = customers.name RETURNING id",
        )
        .bind(store_id)
        .bind(&name)
        .bind(&phone)
        .bind(created)
        .fetch_one(&mut *tx)
        .await?;
        let number: i64 =
            sqlx::query_scalar("UPDATE store_counters SET order_number = order_number + 1 WHERE store_id = $1 RETURNING order_number")
                .bind(store_id)
                .fetch_one(&mut *tx)
                .await?;
        let delivered_at = (status == OrderStatus::Delivered).then(|| created + Duration::hours(rng.range(6, 40)));
        let order_id: Uuid = sqlx::query_scalar(
            "INSERT INTO orders (store_id, number, public_id, customer_id, status, payment_status, channel, currency, customer_name, phone, governorate, address,
                                 subtotal, delivery_fee, total, delivery_cost, created_at, updated_at, delivered_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'IQD',$8,$9,$10,$11,$12,$13,$14,$15,$16,$16,$17) RETURNING id",
        )
        .bind(store_id)
        .bind(number)
        .bind(Uuid::new_v4().simple().to_string()[..16].to_string())
        .bind(customer_id)
        .bind(status.as_str())
        .bind(if status == OrderStatus::Delivered { "paid" } else { "unpaid" })
        .bind(channel)
        .bind(&name)
        .bind(&phone)
        .bind(governorate)
        .bind(*rng.pick(AREAS))
        .bind(subtotal)
        .bind(fee)
        .bind(subtotal + fee)
        .bind(if status == OrderStatus::Delivered { fee * 3 / 4 } else { 0 })
        .bind(created)
        .bind(delivered_at)
        .fetch_one(&mut *tx)
        .await?;
        for (index, quantity) in &chosen {
            let v = &variants[*index];
            sqlx::query(
                "INSERT INTO order_lines (store_id, order_id, variant_id, product_id, category_id, product_title, variant_title, image, unit_price, unit_cost, quantity, line_total)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            )
            .bind(store_id)
            .bind(order_id)
            .bind(v.0)
            .bind(v.1)
            .bind(v.2)
            .bind(&v.3)
            .bind(&v.4)
            .bind(&v.7)
            .bind(v.5)
            .bind(v.6)
            .bind(quantity)
            .bind(v.5 * i64::from(*quantity))
            .execute(&mut *tx)
            .await?;
            if !status.releases_stock() {
                sqlx::query("UPDATE variants SET available = greatest(available - $1, 0) WHERE id = $2")
                    .bind(quantity)
                    .bind(v.0)
                    .execute(&mut *tx)
                    .await?;
                sqlx::query("INSERT INTO inventory_movements (store_id, variant_id, delta, reason, order_id, actor_name, created_at) VALUES ($1,$2,$3,'sale',$4,'seed',$5)")
                    .bind(store_id)
                    .bind(v.0)
                    .bind(-quantity)
                    .bind(order_id)
                    .bind(created)
                    .execute(&mut *tx)
                    .await?;
            }
        }
        sqlx::query("INSERT INTO order_events (store_id, order_id, kind, to_status, actor_name, created_at) VALUES ($1,$2,'created','pending','الزبون',$3)")
            .bind(store_id)
            .bind(order_id)
            .bind(created)
            .execute(&mut *tx)
            .await?;
        if status != OrderStatus::Pending {
            sqlx::query("INSERT INTO order_events (store_id, order_id, kind, from_status, to_status, actor_name, created_at) VALUES ($1,$2,'status','pending',$3,'seed',$4)")
                .bind(store_id)
                .bind(order_id)
                .bind(status.as_str())
                .bind(delivered_at.unwrap_or(created + Duration::hours(2)))
                .execute(&mut *tx)
                .await?;
        }
        if status == OrderStatus::Pending {
            sqlx::query(
                "INSERT INTO notifications (store_id, kind, title, body, order_id, created_at) VALUES ($1,'new_order',$2,$3,$4,$5)",
            )
            .bind(store_id)
            .bind(format!("طلب جديد #{number}"))
            .bind(&name)
            .bind(order_id)
            .bind(created)
            .execute(&mut *tx)
            .await?;
        }
    }

    for months_back in 0..3i64 {
        let day = (now - Duration::days(30 * months_back)).date_naive();
        let rows: &[(&str, &str, i64)] = if months_back == 0 {
            &[("إيجار المحل", "rent", 750_000), ("اشتراك الإنترنت", "utilities", 45_000)]
        } else {
            &[
                ("إيجار المحل", "rent", 750_000),
                ("رواتب", "salaries", 1_200_000),
                ("كهرباء ومولدة", "utilities", 210_000),
                ("إعلانات إنستغرام", "marketing", 180_000),
            ]
        };
        for (title, category, amount) in rows {
            sqlx::query("INSERT INTO expenses (store_id, name, category, amount, spent_on) VALUES ($1,$2,$3,$4,$5)")
                .bind(store_id)
                .bind(title)
                .bind(category)
                .bind(amount)
                .bind(day)
                .execute(&mut *tx)
                .await?;
        }
    }
    tx.commit().await?;
    println!(
        "{slug}: created at {} (users {slug}-owner / {slug}-sales)",
        state.config.origin_for(&hostname)
    );
    Ok(())
}
