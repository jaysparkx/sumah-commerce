#!/usr/bin/env python3
"""Generates crates/sumah-server/store-templates.json — the Studio template catalog.

Edit the TEMPLATES list below, then run:  python3 scripts/gen-templates.py
Each template = theme (design tokens) + home-page sections + Arabic starter copy.
`{store}` is replaced with the merchant's store name when a template is applied.
"""
import json
import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "crates/sumah-server/store-templates.json"

_n = 0


def sec(kind, variant=None, style=None, **props):
    global _n
    _n += 1
    s = {"id": f"{kind}-{_n}", "type": kind, "props": props}
    if variant:
        s["variant"] = variant
    if style:
        s["style"] = style
    return s


def hero(variant, title, subtitle, eyebrow="", cta="تسوّق الآن", cta2="", style=None, **extra):
    return sec("hero", variant, style, title=title, subtitle=subtitle, eyebrow=eyebrow, image="",
               ctaLabel=cta, ctaHref="/products", cta2Label=cta2, cta2Href="/products", **extra)


def cats(variant="tiles", title="تسوّق حسب القسم", style=None):
    return sec("categories", variant, style, title=title, limit=12)


def products(title, source="latest", variant="grid", limit=8, subtitle="", style=None):
    return sec("products", variant, style, title=title, subtitle=subtitle, source=source, limit=limit, showMore=True)


def features(items, variant="cards", title="", style=None):
    return sec("features", variant, style, title=title,
               items=[{"icon": i, "title": t, "text": x} for i, t, x in items])


def banner(variant, title, text, cta="اكتشف الآن", eyebrow="", style=None):
    return sec("banner", variant, style, title=title, text=text, eyebrow=eyebrow, image="", ctaLabel=cta, ctaHref="/products")


def offer(variant, title, text, eyebrow="عرض محدود", cta="احصل على العرض", style=None):
    return sec("offer", variant, style, eyebrow=eyebrow, title=title, text=text, endsAt="", ctaLabel=cta, ctaHref="/products")


def quotes(items, title="ماذا يقول زبائننا", variant="cards", style=None):
    return sec("testimonials", variant, style, title=title,
               items=[{"name": n, "city": c, "text": t, "rating": 5} for n, c, t in items])


def faq(items, title="أسئلة شائعة", variant="list", style=None):
    return sec("faq", variant, style, title=title, items=[{"q": q, "a": a} for q, a in items])


def text(title, body, variant="plain", eyebrow="", style=None):
    return sec("text", variant, style, title=title, body=body, eyebrow=eyebrow, ctaLabel="", ctaHref="/products")


def stats(items, title="", variant="plain", style=None):
    return sec("stats", variant, style, title=title, items=[{"value": v, "label": l} for v, l in items])


def steps(items, title="كيف تطلب؟", variant="numbered", style=None):
    return sec("steps", variant, style, title=title, items=[{"title": t, "text": x} for t, x in items])


def contact(title="عندك سؤال؟ كلّمنا", text="فريقنا يرد عليك بسرعة على واتساب.", variant="card", style=None):
    return sec("contact", variant, style, title=title, text=text, buttonLabel="راسلنا على واتساب")


def slides(items, variant="full", style=None):
    return sec("slideshow", variant, style, autoplay=True,
               items=[{"title": t, "text": x, "image": "", "ctaLabel": c, "ctaHref": "/products"} for t, x, c in items])


def spacer(variant="line"):
    return sec("spacer", variant, None, size=1)


def theme(primary, accent, background, foreground, font="tajawal", heading=None, radius="md", buttons="pill",
          fill="gradient", cards="shadow", density="normal", header="pill", ratio="square", fit="contain",
          cols=4, mcols=2, heading_size="m", search=True, card=None):
    return {
        "colors": {"primary": primary, "accent": accent, "background": background, "foreground": foreground, "card": card},
        "font": font, "headingFont": heading or font, "radius": radius, "buttons": buttons, "buttonFill": fill,
        "cards": cards, "density": density, "header": header, "headerSearch": search, "productRatio": ratio,
        "productFit": fit, "productColumns": cols, "mobileColumns": mcols, "headingSize": heading_size,
    }


COD = [("cash", "الدفع عند الاستلام", "ادفع نقداً عند وصول طلبك"),
       ("truck", "توصيل لكل المحافظات", "نوصل لجميع محافظات العراق"),
       ("return", "استبدال سهل", "استبدل خلال ٣ أيام من الاستلام")]
ORDER_STEPS = [("اختر منتجك", "تصفح وأضف ما يعجبك للسلة"),
               ("أكمل الطلب", "اكتب اسمك ورقمك وعنوانك فقط"),
               ("استلم وادفع", "يوصلك الطلب وتدفع عند الاستلام")]
BASIC_FAQ = [("كم يستغرق التوصيل؟", "داخل بغداد خلال ٢٤ ساعة، وباقي المحافظات من ٢ إلى ٣ أيام."),
             ("هل الدفع عند الاستلام؟", "نعم، تدفع نقداً عند وصول الطلب ولا تحتاج بطاقة."),
             ("هل يمكنني الاستبدال؟", "نعم، يمكنك الاستبدال خلال ٣ أيام إذا كان المنتج بحالته الأصلية.")]

T = []


def add(id, name, category, description, th, sections, tags=()):
    T.append({"id": id, "name": name, "category": category, "description": description,
              "tags": list(tags), "theme": th, "sections": sections})


# ---------------- general ----------------
add("aurora", "أورورا", "general", "تصميم نظيف ومتوازن يناسب أي متجر — نقطة بداية ممتازة.",
    theme("#0B1220", "#049193", "#F7F9FC", "#0B1220"),
    [hero("split", "{store}", "تسوّق بسهولة واطلب بالدفع عند الاستلام", "الدفع عند الاستلام · توصيل لكل المحافظات", cta2="كل المنتجات"),
     cats(), products("وصل حديثاً"), features(COD), products("الأكثر مبيعاً", "best"), faq(BASIC_FAQ)])

add("lagoon", "لاغون", "general", "ألوان بحرية هادئة ومنتجات بارزة لمتاجر متعددة الأقسام.",
    theme("#006D77", "#E29578", "#F0FBFA", "#10302F", font="noto-kufi", radius="lg", fill="solid"),
    [slides([("تشكيلة جديدة كل أسبوع", "منتجات مختارة بعناية وبأسعار مناسبة", "تسوّق الآن"),
             ("توصيل لكل العراق", "اطلب الآن وادفع عند الاستلام", "اطلب الآن")]),
     cats("cards"), products("وصل حديثاً", variant="carousel"), offer("accent", "خصومات نهاية الأسبوع", "وفّر حتى ٣٠٪ على منتجات مختارة"),
     products("الأكثر مبيعاً", "best"), features(COD, "row"), quotes([("سارة", "بغداد", "الطلب وصل بسرعة والتغليف ممتاز."), ("علي", "البصرة", "أسعار حلوة وتعامل محترم.")])])

add("mono", "مونو", "general", "بسيط بالأبيض والأسود، خطوط حادة ومساحات واسعة.",
    theme("#000000", "#6B7280", "#FFFFFF", "#0A0A0A", font="ibm-plex", radius="none", buttons="square", fill="solid",
          cards="border", header="centered", density="airy", heading_size="l"),
    [hero("minimal", "{store}", "أقل، لكن أفضل.", "", cta="تسوّق المجموعة"), products("المجموعة الجديدة", limit=8),
     cats("chips", ""), text("قصتنا", "نختار كل قطعة بعناية لأننا نؤمن أن البساطة جودة.", "plain", style={"align": "center"}),
     products("الأكثر طلباً", "best", limit=4), contact(variant="band")])

add("bazaar", "بازار", "general", "روح السوق العراقي الأصيل بألوان دافئة وخط عربي مميز.",
    theme("#7C2D12", "#0F766E", "#FBF5E9", "#2B1B12", font="tajawal", heading="reem-kufi", radius="md", fill="solid"),
    [hero("centered", "أهلاً بكم في {store}", "كل ما تحتاجه من السوق، يوصلك لباب البيت", "من السوق لبيتك"),
     cats("circles"), products("بضاعة جديدة"), banner("gradient", "عروض الجمعة", "أسعار خاصة كل جمعة على منتجات مختارة"),
     products("الأكثر طلباً", "best"), steps(ORDER_STEPS), contact()])

add("luxe", "لوكس", "general", "فخامة داكنة بلمسات ذهبية للمتاجر الراقية.",
    theme("#D4AF37", "#D4AF37", "#0C0C0E", "#F3EFE6", font="tajawal", heading="el-messiri", radius="sm", fill="outline",
          cards="border", header="centered", ratio="portrait", fit="cover", cols=3, heading_size="l"),
    [hero("centered", "{store}", "تشكيلة حصرية لمن يقدّر التفاصيل", "مجموعة حصرية", cta="استكشف المجموعة"),
     products("المختارات", limit=6), banner("split", "صُنع ليدوم", "خامات فاخرة وتشطيب يدوي"),
     features([("award", "جودة مضمونة", "منتجات أصلية ١٠٠٪"), ("gift", "تغليف فاخر", "جاهز للإهداء"), ("truck", "توصيل خاص", "لكل المحافظات")], "centered"),
     quotes([("نور", "أربيل", "تجربة راقية من أول رسالة إلى الاستلام.")], variant="centered")])

# ---------------- electronics ----------------
add("volt", "فولت", "electronics", "داكن تقني بلمسات زرقاء — مثالي للإلكترونيات والأجهزة.",
    theme("#3B82F6", "#22D3EE", "#0B0F17", "#E6EDF7", font="readex", radius="md", fill="solid", cards="border", header="bar"),
    [hero("split", "أحدث التقنيات في {store}", "أجهزة أصلية بضمان وتوصيل سريع", "ضمان على كل الأجهزة"),
     cats("cards"), products("وصل حديثاً", variant="carousel"),
     offer("accent", "عروض التقنية", "خصومات على السماعات والإكسسوارات"),
     products("الأكثر مبيعاً", "best"), features([("shield", "ضمان سنة", "على جميع الأجهزة"), ("truck", "توصيل ٢٤ ساعة", "داخل بغداد"), ("cash", "الدفع عند الاستلام", "بدون بطاقة")], "row"),
     faq(BASIC_FAQ, variant="columns")])

add("circuit", "سيركت", "electronics", "فاتح ونظيف للموبايلات والإكسسوارات.",
    theme("#0F62FE", "#00B3A4", "#F5F7FA", "#121619", font="ibm-plex", radius="md", buttons="rounded", fill="solid"),
    [hero("split", "{store} للموبايلات والإكسسوارات", "شواحن، كفرات، سماعات — كلها أصلية", "أصلي ١٠٠٪"),
     cats("chips", ""), products("وصل حديثاً"), banner("overlay", "اشحن أسرع", "شواحن سريعة بقدرات تصل إلى ٦٥ واط"),
     products("عروض", "sale"), features(COD, "row"), contact()])

add("pixel", "بكسل", "electronics", "ألوان نيون قوية لمتاجر الألعاب والجيمنغ.",
    theme("#8B5CF6", "#F43F5E", "#0D0A1A", "#F1EEFF", font="changa", radius="sm", buttons="square", fill="gradient",
          cards="border", header="bar", heading_size="l"),
    [slides([("مستوى جديد من اللعب", "أجهزة وإكسسوارات أصلية", "تسوّق الآن"), ("عروض الجيمرز", "خصومات على اليدات والسماعات", "شوف العروض")]),
     cats("tiles"), products("وصل حديثاً", variant="carousel"), offer("dark", "تحدي الأسبوع", "اشترِ يدتين واحصل على خصم ١٥٪"),
     products("الأكثر مبيعاً", "best"), stats([("+٥٠٠٠", "لاعب سعيد"), ("٢٤ ساعة", "توصيل بغداد"), ("١٠٠٪", "منتجات أصلية")])])

add("tick", "تِك", "electronics", "أنيق وداكن للساعات والإكسسوارات الذكية.",
    theme("#E5E5E5", "#B8860B", "#0F1115", "#F2F2F2", font="readex", heading="el-messiri", radius="sm", buttons="square",
          fill="solid", cards="border", header="centered", ratio="portrait", fit="cover", cols=3),
    [hero("centered", "الوقت بأسلوبك", "ساعات كلاسيكية وذكية بضمان", "{store}"), products("أحدث الساعات", limit=6),
     banner("split", "هدية لا تُنسى", "تغليف هدايا مجاني مع كل ساعة"), features(COD, "centered"), faq(BASIC_FAQ)])

# ---------------- fashion ----------------
add("silk", "حرير", "fashion", "ناعم وأنثوي لملابس وإكسسوارات النساء.",
    theme("#B5838D", "#E5989B", "#FBF6F3", "#3D2C2E", font="tajawal", heading="el-messiri", radius="lg", cards="flat",
          ratio="portrait", fit="cover", cols=4, heading_size="l"),
    [hero("split", "أناقتك تبدأ من {store}", "تشكيلة الموسم الجديد وصلت", "مجموعة الموسم"),
     cats("circles", ""), products("وصل حديثاً"), banner("overlay", "فساتين السهرة", "تصاميم مختارة لكل مناسبة"),
     products("الأكثر طلباً", "best"), quotes([("زينب", "النجف", "القماش حلو جداً والمقاس مضبوط."), ("مريم", "بغداد", "أسرع توصيل جربته.")]),
     features(COD, "row")])

add("tailor", "تيلور", "fashion", "رجالي كلاسيكي بخطوط واضحة وألوان محايدة.",
    theme("#1F2933", "#B08D57", "#F4F4F2", "#111827", font="almarai", radius="none", buttons="square", fill="solid",
          cards="border", header="centered", ratio="portrait", fit="cover", cols=4),
    [hero("cover", "{store}", "قمصان، بدلات، وإكسسوارات رجالية", "مجموعة الرجال", overlay=50),
     cats("tiles"), products("وصل حديثاً"), text("القياس المثالي", "دليل مقاسات واضح لكل قطعة، واستبدال سهل إذا ما ناسبك المقاس.", "panel"),
     products("الأكثر مبيعاً", "best"), features(COD, "row")])

add("abaya", "عباءة", "fashion", "راقٍ ومحتشم للعبايات والأزياء المحتشمة.",
    theme("#3E2C23", "#C2A878", "#F7F3EE", "#2A1F19", font="tajawal", heading="amiri", radius="sm", fill="solid",
          cards="flat", header="centered", ratio="portrait", fit="cover", cols=3, heading_size="l", density="airy"),
    [hero("centered", "{store}", "عبايات بتصاميم راقية وأقمشة فاخرة", "تشكيلة جديدة"),
     products("أحدث العبايات", limit=6), banner("gradient", "تفصيل حسب الطلب", "اختاري المقاس والقماش ونفصّلها لك"),
     steps([("اختاري التصميم", "من التشكيلة أو أرسلي صورة"), ("أرسلي المقاسات", "الطول والعرض فقط"), ("استلمي عبايتك", "خلال ٥ أيام")], "تفصيل بثلاث خطوات"),
     quotes([("فاطمة", "كربلاء", "التفصيل دقيق والقماش ممتاز.")], variant="centered"), contact()])

add("sneaker", "سنيكر", "fashion", "جريء ورياضي للأحذية وملابس الشارع.",
    theme("#111111", "#FF4D00", "#FFFFFF", "#111111", font="tajawal", heading="changa", radius="sm", buttons="square",
          fill="solid", cards="flat", header="bar", ratio="square", fit="cover", heading_size="l"),
    [hero("cover", "خطوتك الجاية", "أحذية أصلية بأحدث الموديلات", "{store}", overlay=40),
     products("وصل حديثاً", variant="carousel"), cats("chips", ""), offer("accent", "دروب الجمعة", "موديلات محدودة — لا تفوتك"),
     products("الأكثر مبيعاً", "best"), features(COD, "row")])

add("pearl", "لؤلؤة", "fashion", "فاخر وناعم للمجوهرات والإكسسوارات.",
    theme("#2B2B2B", "#C5A572", "#FAF8F5", "#1F1F1F", font="tajawal", heading="el-messiri", radius="none", buttons="square",
          fill="solid", cards="border", header="centered", cols=3, density="airy", heading_size="l"),
    [hero("centered", "{store}", "قطع تلمع معك في كل مناسبة", "مجوهرات وإكسسوارات"),
     products("المختارات", limit=6), banner("split", "هدايا لمن تحب", "تغليف فاخر وبطاقة إهداء مجاناً"),
     features([("award", "ذهب وفضة أصلية", "بشهادة ضمان"), ("gift", "تغليف هدايا", "مجاني مع كل طلب"), ("shield", "ضمان الجودة", "على كل قطعة")], "centered"),
     faq(BASIC_FAQ)])

# ---------------- beauty ----------------
add("glow", "جلو", "beauty", "وردي مشرق لمستحضرات التجميل والعناية بالبشرة.",
    theme("#D63384", "#FFB3C6", "#FFF5F7", "#3A1028", font="readex", radius="xl", fill="gradient", cards="flat",
          ratio="portrait", fit="contain"),
    [hero("split", "إشراقتك تبدأ هنا", "منتجات عناية أصلية مختارة لبشرتك", "{store}"),
     cats("circles", ""), products("الجديد في العناية"), offer("accent", "روتينك بخصم", "خصم ٢٠٪ عند شراء ٣ منتجات"),
     products("الأكثر مبيعاً", "best"), steps([("نظّفي", "غسول لطيف صباحاً ومساءً"), ("رطّبي", "مرطب يناسب نوع بشرتك"), ("احمي", "واقي شمس يومياً")], "روتين بسيط", "timeline"),
     quotes([("رُسل", "الموصل", "منتجات أصلية والنتيجة واضحة."), ("هبة", "بغداد", "التغليف مرتب جداً.")])])

add("oud", "عود", "beauty", "داكن فاخر بلمسة ذهبية للعطور والبخور.",
    theme("#C9A44C", "#8C6D2C", "#121212", "#F5F1E8", font="tajawal", heading="amiri", radius="sm", fill="solid",
          cards="border", header="centered", ratio="portrait", cols=3, heading_size="l"),
    [hero("centered", "{store}", "عطور شرقية وعود فاخر يدوم طويلاً", "عطور أصلية"),
     products("أشهر العطور", "best", limit=6), banner("split", "اصنع عطرك", "مزج خاص حسب ذوقك"),
     features([("sparkle", "ثبات عالي", "تركيز يدوم طوال اليوم"), ("gift", "علب هدايا", "جاهزة للإهداء"), ("truck", "توصيل آمن", "لكل المحافظات")], "centered"),
     quotes([("حسين", "النجف", "أفضل عود جربته.")], variant="centered"), contact(variant="band")])

add("care", "كير", "beauty", "نظيف وموثوق للصيدليات ومنتجات الصحة.",
    theme("#0E7490", "#10B981", "#F3F9FB", "#0F2A33", font="ibm-plex", radius="md", buttons="rounded", fill="solid", cards="border"),
    [hero("split", "{store}", "منتجات صحة وعناية أصلية بأسعار مناسبة", "صيدلية موثوقة"),
     cats("cards"), products("وصل حديثاً"), features([("shield", "منتجات مرخّصة", "من مصادر موثوقة"), ("clock", "توصيل سريع", "خلال ٢٤ ساعة"), ("chat", "استشارة مجانية", "اسأل الصيدلي على واتساب")]),
     products("الأكثر طلباً", "best"), faq(BASIC_FAQ), contact("استشارة على واتساب", "صيدلانيّ مختص يجيب على أسئلتك.")])

# ---------------- food ----------------
add("crumb", "كرمب", "food", "دافئ وشهي للمخابز والحلويات.",
    theme("#8B4513", "#F2B33D", "#FFF8EE", "#3B2414", font="tajawal", heading="reem-kufi", radius="lg", fill="solid",
          ratio="landscape", fit="cover", cols=3),
    [hero("split", "{store}", "مخبوزات طازجة كل صباح", "طازج يومياً", cta="اطلب الآن"),
     products("من الفرن اليوم", limit=6), banner("gradient", "طلبات المناسبات", "كيك وحلويات حسب الطلب لكل مناسبة"),
     cats("chips", ""), steps(ORDER_STEPS), quotes([("أم علي", "بغداد", "الكيك طري والطعم خرافي.")])])

add("ember", "إمبر", "food", "داكن وجريء للمطاعم والوجبات السريعة.",
    theme("#E85D04", "#FFBA08", "#1A1210", "#FFF4E6", font="changa", radius="md", buttons="rounded", fill="solid",
          cards="flat", header="bar", ratio="landscape", fit="cover", cols=3, heading_size="l"),
    [hero("cover", "جوعان؟ {store} عنده الحل", "وجبات ساخنة توصلك بأسرع وقت", "توصيل خلال ٤٥ دقيقة", cta="اطلب وجبتك", overlay=55),
     cats("chips", ""), products("الأطباق الأكثر طلباً", "best", limit=6), offer("accent", "وجبة العائلة", "٤ وجبات + مشروبات بسعر مميز"),
     products("القائمة", limit=9), contact("اطلب بالتلفون", "أو راسلنا على واتساب وطلبك يوصل ساخن.", "band")])

add("brew", "برو", "food", "ألوان القهوة الدافئة لمحامص ومقاهي القهوة.",
    theme("#4B2E2A", "#C08552", "#F3EDE6", "#2A1A17", font="tajawal", heading="reem-kufi", radius="lg", cards="flat",
          ratio="square", fit="cover", cols=4),
    [hero("split", "{store}", "قهوة مختصة محمصة طازجة", "محمصة محلية"),
     products("محاصيل جديدة"), text("من الحبة إلى الفنجان", "نحمّص كميات صغيرة أسبوعياً لنضمن لك أطيب نكهة.", "panel"),
     products("أدوات التحضير", "latest", "carousel"), features([("leaf", "حبوب مختارة", "من أفضل المزارع"), ("clock", "تحميص أسبوعي", "طازجة دائماً"), ("truck", "توصيل", "لكل المحافظات")], "row")])

add("harvest", "حصاد", "food", "أخضر منعش للبقالة والخضار والفواكه.",
    theme("#2D6A4F", "#F4A261", "#F6FBF4", "#1B3326", font="almarai", radius="md", fill="solid", density="compact", cols=5),
    [hero("split", "{store} — طازج لبابك", "خضار، فواكه، ومواد غذائية بأسعار السوق", "توصيل نفس اليوم"),
     cats("circles", ""), products("عروض اليوم", "sale", limit=10), products("وصل حديثاً", limit=10),
     features([("leaf", "طازج يومياً", "من المزرعة مباشرة"), ("clock", "نفس اليوم", "للطلبات قبل ٢ ظهراً"), ("cash", "ادفع عند الاستلام", "بدون تعقيد")], "row"),
     steps(ORDER_STEPS)])

add("cocoa", "كاكاو", "food", "بني دافئ للحلويات والشوكولاتة الفاخرة.",
    theme("#5C3317", "#E07A5F", "#FBF3EC", "#2E1A0E", font="tajawal", heading="el-messiri", radius="lg", cards="flat",
          ratio="square", fit="cover", cols=3),
    [hero("centered", "{store}", "شوكولاتة وحلويات تصنع يومك أحلى", "صنع يدوي"),
     products("المفضلة", "best", limit=6), banner("overlay", "علب الهدايا", "صمّم علبتك واختر النكهات"),
     products("جديدنا", limit=6), quotes([("دعاء", "البصرة", "أطيب شوكولاتة بالعراق.")], variant="centered"), contact()])

add("honey", "عسل", "food", "ذهبي طبيعي للعسل والمنتجات العضوية.",
    theme("#92400E", "#F59E0B", "#FFFBEB", "#3A2108", font="tajawal", heading="reem-kufi", radius="lg", fill="solid", cards="flat"),
    [hero("split", "{store}", "عسل طبيعي ١٠٠٪ من مناحل العراق", "طبيعي ومفحوص"),
     products("منتجاتنا"), features([("leaf", "طبيعي ١٠٠٪", "بدون إضافات"), ("award", "مفحوص مخبرياً", "بشهادة جودة"), ("truck", "توصيل آمن", "تغليف محكم")], "centered"),
     text("من المنحل إلى بيتك", "نتعامل مباشرة مع النحالين لنضمن لك عسلاً أصلياً بسعر عادل.", "panel", style={"align": "center"}),
     faq([("كيف أعرف أن العسل أصلي؟", "كل دفعة مفحوصة مخبرياً ونرسل الشهادة عند الطلب."), ("هل يتبلور العسل؟", "نعم، التبلور طبيعي ودليل على أصالة العسل.")])])

add("fresh", "فريش", "food", "حيوي وملوّن للعصائر والأكل الصحي.",
    theme("#16A34A", "#F97316", "#F7FFF7", "#14301D", font="changa", radius="xl", fill="solid", cards="flat",
          ratio="portrait", fit="cover"),
    [hero("split", "طاقة طبيعية من {store}", "عصائر طازجة وسلطات صحية", "صحي ولذيذ", cta="اطلب الآن"),
     products("القائمة", limit=8), offer("accent", "اشتراك الأسبوع", "٧ عصائر بسعر ٥"),
     features([("leaf", "مكونات طازجة", "يومياً"), ("heart", "بدون سكر مضاف", "صحي ١٠٠٪"), ("clock", "توصيل سريع", "خلال ساعة")], "row")])

# ---------------- home ----------------
add("nest", "نِست", "home", "هادئ وعصري لديكور المنزل والإكسسوارات.",
    theme("#3F4E4F", "#A27B5C", "#F5F1EB", "#2C3333", font="noto-kufi", radius="md", cards="flat", ratio="portrait", fit="cover"),
    [hero("split", "{store}", "لمسات بسيطة تغيّر شكل بيتك", "ديكور منزلي"),
     cats("cards"), products("وصل حديثاً"), banner("split", "غرفة المعيشة", "قطع مختارة لتنسيق متكامل"),
     products("الأكثر مبيعاً", "best"), features(COD, "row")])

add("oak", "أوك", "home", "طبيعي وفسيح للأثاث والمفروشات.",
    theme("#2F2A24", "#8D6E4C", "#EFEBE6", "#1F1B16", font="almarai", radius="none", buttons="square", fill="solid",
          cards="flat", header="bar", ratio="landscape", fit="cover", cols=3, density="airy", heading_size="l"),
    [hero("cover", "{store}", "أثاث متين بتصاميم تعيش معك سنين", "صناعة محلية", overlay=45),
     cats("tiles"), products("أحدث القطع", limit=6), stats([("+١٥", "سنة خبرة"), ("+٣٠٠٠", "بيت مفروش"), ("سنتين", "ضمان")], variant="cards"),
     steps([("اختر القطعة", "من المعرض أو الموقع"), ("حدد اللون والقياس", "نفصّل حسب طلبك"), ("نوصل ونركّب", "مجاناً داخل بغداد")], "من الطلب للتركيب", "timeline"),
     contact()])

add("bloom", "بلوم", "home", "رومانسي وناعم لمحلات الورد والهدايا.",
    theme("#7B2D43", "#E8A0BF", "#FDF7F9", "#3A1420", font="tajawal", heading="amiri", radius="xl", cards="flat",
          ratio="portrait", fit="cover", cols=3, heading_size="l"),
    [hero("centered", "{store}", "باقات ورد طبيعي توصل بنفس اليوم", "ورد طبيعي"),
     products("باقات اليوم", limit=6), banner("gradient", "مناسبتك علينا", "تنسيق ورد للأعراس والتخرج والمواليد"),
     steps([("اختر الباقة", "أو اطلب تنسيق خاص"), ("اكتب بطاقتك", "رسالة بخط اليد"), ("نوصلها", "بنفس اليوم في بغداد")]),
     quotes([("رغد", "بغداد", "الورد وصل طازج وريحته حلوة.")], variant="centered")])

add("gift", "جِفت", "home", "احتفالي وملوّن لمتاجر الهدايا والمناسبات.",
    theme("#C1121F", "#F4A261", "#FFF7F2", "#3A0A0E", font="tajawal", heading="reem-kufi", radius="lg", fill="solid"),
    [hero("split", "هدية تفرّح من {store}", "هدايا لكل مناسبة مع تغليف مجاني", "تغليف مجاني"),
     cats("circles", "هدايا حسب المناسبة"), products("الأكثر إهداءً", "best"), offer("dark", "عرض المناسبات", "بطاقة إهداء مجانية مع كل طلب"),
     products("جديدنا"), contact("تحتاج فكرة هدية؟", "قلّنا الميزانية والمناسبة ونقترح عليك.")])

add("atelier", "أتيليه", "home", "حِرفي ودافئ للمنتجات اليدوية والفنية.",
    theme("#9C6644", "#7F5539", "#F8F4EF", "#2E2016", font="tajawal", heading="el-messiri", radius="md", cards="flat",
          ratio="portrait", fit="cover", cols=3),
    [hero("split", "{store}", "قطع مصنوعة يدوياً بحب", "صناعة يدوية"),
     products("أحدث الأعمال", limit=6), text("خلف كل قطعة قصة", "كل منتج نصنعه بأيدينا، لذلك لا توجد قطعتان متطابقتان تماماً.", "plain", style={"align": "center", "bg": "card"}),
     products("الأكثر طلباً", "best", limit=6), quotes([("ياسمين", "السليمانية", "شغل يدوي متقن وتفاصيل جميلة.")])])

# ---------------- kids ----------------
add("tiny", "تايني", "kids", "مرح وناعم لملابس الأطفال والمواليد.",
    theme("#FF6B6B", "#4ECDC4", "#FFF9F0", "#2D3047", font="changa", radius="xl", fill="solid", cards="flat",
          ratio="portrait", fit="cover"),
    [hero("split", "{store} لأحلى الصغار", "ملابس ناعمة وآمنة لطفلك", "قطن ١٠٠٪"),
     cats("circles", "حسب العمر"), products("وصل حديثاً"), features([("heart", "خامات آمنة", "مناسبة لبشرة الأطفال"), ("return", "استبدال المقاس", "مجاناً"), ("truck", "توصيل سريع", "لكل المحافظات")], "centered"),
     products("الأكثر مبيعاً", "best"), faq(BASIC_FAQ)])

add("toybox", "توي بوكس", "kids", "ألوان مبهجة لمتاجر الألعاب.",
    theme("#5B5BD6", "#FFB703", "#F0F7FF", "#1E1B4B", font="changa", radius="xl", fill="solid", heading_size="l"),
    [slides([("ألعاب تنمّي الخيال", "ألعاب تعليمية وممتعة لكل الأعمار", "تسوّق الآن"), ("هدايا الأعياد", "اختار هدية تفرّح طفلك", "شوف الهدايا")], "card"),
     cats("tiles"), products("ألعاب جديدة", variant="carousel"), offer("accent", "اشترِ ٢ والثالثة مجاناً", "على ألعاب مختارة"),
     products("الأكثر مبيعاً", "best"), features(COD, "row")])

# ---------------- sports & hobbies ----------------
add("stride", "سترايد", "sports", "حماسي وقوي للمستلزمات الرياضية.",
    theme("#E63946", "#1D3557", "#F4F6F8", "#0B1320", font="readex", heading="changa", radius="sm", buttons="square", fill="solid",
          cards="flat", header="bar", ratio="square", fit="cover", heading_size="l"),
    [hero("cover", "تجاوز حدودك", "ملابس وأدوات رياضية من {store}", "أداء أعلى", overlay=50),
     cats("tiles"), products("وصل حديثاً", variant="carousel"), stats([("+٢٠٠", "منتج رياضي"), ("+٨٠٠٠", "رياضي سعيد"), ("٢٤ ساعة", "توصيل")]),
     products("الأكثر مبيعاً", "best"), features(COD, "row")])

add("paw", "باو", "more", "ودود ودافئ لمستلزمات الحيوانات الأليفة.",
    theme("#E76F51", "#2A9D8F", "#FFF8F0", "#264653", font="almarai", radius="lg", fill="solid"),
    [hero("split", "{store} لأصدقائك الأليفين", "أكل، ألعاب، وعناية للقطط والكلاب", "كل ما يحتاجه أليفك"),
     cats("circles", ""), products("وصل حديثاً"), features([("heart", "منتجات آمنة", "مختارة بعناية"), ("truck", "توصيل سريع", "لكل المحافظات"), ("chat", "نصائح مجانية", "اسألنا على واتساب")]),
     products("الأكثر طلباً", "best"), contact()])

add("ink", "حبر", "more", "كلاسيكي هادئ للكتب والقرطاسية.",
    theme("#264653", "#E9C46A", "#FAF7F2", "#1D2D35", font="tajawal", heading="amiri", radius="sm", fill="solid",
          cards="border", ratio="portrait", fit="contain", cols=5, heading_size="l"),
    [hero("split", "{store}", "كتب وروايات وقرطاسية لكل قارئ", "مكتبة"),
     products("إصدارات جديدة", limit=10), cats("chips", ""), banner("gradient", "تجهيزات المدارس", "كل القرطاسية بقائمة واحدة"),
     products("الأكثر مبيعاً", "best", limit=10), quotes([("أحمد", "الديوانية", "الكتب أصلية والتغليف ممتاز.")])])

add("garage", "كراج", "more", "عملي وقوي لقطع غيار السيارات والعدد.",
    theme("#212529", "#FFC300", "#F2F2F2", "#111111", font="changa", radius="none", buttons="square", fill="solid",
          cards="border", header="bar", density="compact", cols=5),
    [hero("split", "{store} لقطع الغيار", "قطع أصلية وتجارية لكل السيارات", "مضمون ومجرّب"),
     cats("tiles"), products("وصل حديثاً", limit=10), features([("shield", "قطع مضمونة", "مع كفالة"), ("truck", "توصيل سريع", "للورش والمحافظات"), ("chat", "مساعدة بالاختيار", "أرسل رقم الشاصي")], "row"),
     steps([("أرسل نوع السيارة", "الموديل والسنة"), ("نحدد القطعة", "ونأكد التوافق"), ("توصلك", "وتدفع عند الاستلام")], "ما تعرف القطعة؟"),
     contact("استفسر عن قطعة", "أرسل صورة القطعة أو رقم الشاصي على واتساب.", "band")])

OUT.write_text(json.dumps(T, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(T)} templates → {OUT}")
