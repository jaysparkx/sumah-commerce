//! Storefront design system: the theme a merchant edits in the Studio, the per-section style
//! options, and the built-in template catalog.
//!
//! Everything a merchant can set is whitelisted here: colors must be `#RRGGBB`, every other
//! option is one of a fixed set of values, and the storefront only ever receives CSS variables
//! and class names produced by this module — never raw merchant strings.

use serde_json::{json, Map, Value};
use std::sync::OnceLock;

/// One selectable value: (stored id, value used by the renderer).
type Choice = (&'static str, &'static str);

pub const FONTS: [Choice; 10] = [
    ("tajawal", "Tajawal"),
    ("cairo", "Cairo"),
    ("ibm-plex", "\"IBM Plex Sans Arabic\""),
    ("almarai", "Almarai"),
    ("noto-kufi", "\"Noto Kufi Arabic\""),
    ("readex", "\"Readex Pro\""),
    ("el-messiri", "\"El Messiri\""),
    ("amiri", "Amiri"),
    ("changa", "Changa"),
    ("reem-kufi", "\"Reem Kufi\""),
];
const RADIUS: [&str; 5] = ["none", "sm", "md", "lg", "xl"];
const BUTTONS: [&str; 3] = ["pill", "rounded", "square"];
const BUTTON_FILL: [&str; 3] = ["gradient", "solid", "outline"];
const CARDS: [&str; 3] = ["shadow", "border", "flat"];
const DENSITY: [&str; 3] = ["compact", "normal", "airy"];
const HEADER: [&str; 3] = ["pill", "bar", "centered"];
const RATIO: [&str; 3] = ["square", "portrait", "landscape"];
const FIT: [&str; 2] = ["contain", "cover"];
const HEADING: [&str; 3] = ["s", "m", "l"];

const SEC_BG: [&str; 7] = ["none", "card", "soft", "tint", "primary", "accent", "dark"];
const SEC_PAD: [&str; 4] = ["none", "s", "m", "l"];
const SEC_WIDTH: [&str; 4] = ["normal", "narrow", "wide", "full"];

/// Section types and the layout variants each one offers (first = default).
pub const SECTIONS: [(&str, &[&str]); 18] = [
    ("hero", &["split", "centered", "cover", "minimal"]),
    ("slideshow", &["full", "card"]),
    ("categories", &["tiles", "circles", "chips", "cards"]),
    ("products", &["grid", "carousel"]),
    ("banner", &["overlay", "split", "gradient"]),
    ("offer", &["dark", "accent", "light"]),
    ("features", &["cards", "row", "centered"]),
    ("testimonials", &["cards", "centered"]),
    ("faq", &["list", "columns"]),
    ("text", &["plain", "panel"]),
    ("image", &["rounded", "plain"]),
    ("gallery", &["grid", "mosaic"]),
    ("video", &["wide", "split"]),
    ("stats", &["plain", "cards"]),
    ("logos", &["row", "grid"]),
    ("steps", &["numbered", "timeline"]),
    ("contact", &["card", "band"]),
    ("spacer", &["space", "line"]),
];

pub fn section_variants(kind: &str) -> Option<&'static [&'static str]> {
    SECTIONS.iter().find(|(k, _)| *k == kind).map(|(_, v)| *v)
}

fn pick<'a>(value: &Value, allowed: &[&'a str]) -> &'a str {
    value
        .as_str()
        .and_then(|s| allowed.iter().find(|a| **a == s).copied())
        .unwrap_or(allowed[0])
}

fn pick_or<'a>(value: &Value, allowed: &[&'a str], default: &'a str) -> &'a str {
    value
        .as_str()
        .and_then(|s| allowed.iter().find(|a| **a == s).copied())
        .unwrap_or(default)
}

fn font_id(value: &Value, default: &'static str) -> &'static str {
    value
        .as_str()
        .and_then(|s| FONTS.iter().find(|(id, _)| *id == s).map(|(id, _)| *id))
        .unwrap_or(default)
}

fn font_family(id: &str) -> &'static str {
    FONTS.iter().find(|(f, _)| *f == id).map(|(_, v)| *v).unwrap_or("Tajawal")
}

pub fn is_hex(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn hex_or(value: &Value, fallback: &str) -> String {
    match value.as_str() {
        Some(v) if is_hex(v) => v.to_ascii_uppercase(),
        _ => fallback.to_string(),
    }
}

fn rgb(hex: &str) -> (f64, f64, f64) {
    let c = |i: usize| f64::from(u8::from_str_radix(&hex[i..i + 2], 16).unwrap_or(0));
    (c(1), c(3), c(5))
}

/// WCAG relative luminance (0 = black, 1 = white).
pub fn luminance(hex: &str) -> f64 {
    let lin = |c: f64| {
        let c = c / 255.0;
        if c <= 0.03928 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    let (r, g, b) = rgb(hex);
    0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/// Mixes `a` toward `b` by `t` (0..1).
fn mix(a: &str, b: &str, t: f64) -> String {
    let (ar, ag, ab) = rgb(a);
    let (br, bg, bb) = rgb(b);
    let m = |x: f64, y: f64| (x + (y - x) * t).round().clamp(0.0, 255.0) as u8;
    format!("#{:02X}{:02X}{:02X}", m(ar, br), m(ag, bg), m(ab, bb))
}

/// Text color readable on top of `bg`.
fn on(bg: &str) -> &'static str {
    if luminance(bg) > 0.45 {
        "#0B1220"
    } else {
        "#FFFFFF"
    }
}

/// Normalizes a theme object: every key present, every value whitelisted.
/// `base` supplies colors when the input has none (e.g. the store's legacy settings).
pub fn sanitize_theme(input: &Value, base: &Value) -> Value {
    let colors = &input["colors"];
    let base_colors = &base["colors"];
    let color = |key: &str, fallback: &str| hex_or(&colors[key], &hex_or(&base_colors[key], fallback));
    let card = match colors["card"].as_str() {
        Some(c) if is_hex(c) => Value::from(c.to_ascii_uppercase()),
        _ => Value::Null,
    };
    let body = font_id(&input["font"], font_id(&base["font"], "tajawal"));
    let cols = input["productColumns"].as_i64().filter(|c| (2..=5).contains(c)).unwrap_or(4);
    let mcols = input["mobileColumns"].as_i64().filter(|c| (1..=2).contains(c)).unwrap_or(2);
    json!({
        "preset": input["preset"].as_str().filter(|p| p.len() <= 40 && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')).unwrap_or(""),
        "colors": {
            "primary": color("primary", "#0B1220"),
            "accent": color("accent", "#049193"),
            "background": color("background", "#F7F9FC"),
            "foreground": color("foreground", "#0B1220"),
            "card": card,
        },
        "font": body,
        "headingFont": font_id(&input["headingFont"], body),
        "radius": pick_or(&input["radius"], &RADIUS, pick_or(&base["radius"], &RADIUS, "md")),
        "buttons": pick(&input["buttons"], &BUTTONS),
        "buttonFill": pick(&input["buttonFill"], &BUTTON_FILL),
        "cards": pick(&input["cards"], &CARDS),
        "density": pick_or(&input["density"], &DENSITY, "normal"),
        "header": pick(&input["header"], &HEADER),
        "headerSearch": input["headerSearch"].as_bool().unwrap_or(true),
        "productRatio": pick(&input["productRatio"], &RATIO),
        "productFit": pick(&input["productFit"], &FIT),
        "productColumns": cols,
        "mobileColumns": mcols,
        "headingSize": pick_or(&input["headingSize"], &HEADING, "m"),
    })
}

/// The theme stored before the Studio owned design (Settings → theme), in the new shape.
pub fn from_legacy(settings: &Value) -> Value {
    let t = &settings["theme"];
    let legacy = json!({
        "colors": { "primary": t["primary"], "accent": t["accent"], "background": t["background"], "foreground": t["foreground"] },
        "font": t["font"], "radius": t["radius"],
    });
    sanitize_theme(&legacy, &Value::Null)
}

/// The published design of a store: `settings.design` (written on publish) or the legacy theme.
pub fn published(settings: &Value) -> Value {
    if settings["design"].is_object() {
        sanitize_theme(&settings["design"], &Value::Null)
    } else {
        from_legacy(settings)
    }
}

/// What the storefront shell needs from a theme.
pub struct ThemeOut {
    pub css: String,
    pub body_class: String,
}

/// Renders a (sanitized) theme into CSS custom properties + body classes.
pub fn render(theme: &Value) -> ThemeOut {
    let theme = sanitize_theme(theme, &Value::Null);
    let c = &theme["colors"];
    let s = |key: &str| c[key].as_str().unwrap_or("#000000").to_string();
    let (primary, accent, bg, fg) = (s("primary"), s("accent"), s("background"), s("foreground"));
    let dark = luminance(&bg) < 0.2;
    let card = c["card"]
        .as_str()
        .map(String::from)
        .unwrap_or_else(|| if dark { mix(&bg, "#FFFFFF", 0.06) } else { "#FFFFFF".into() });
    let (soft, line, muted, canvas) = if dark {
        (
            mix(&card, "#FFFFFF", 0.06),
            mix(&card, "#FFFFFF", 0.12),
            mix(&fg, &bg, 0.38),
            bg.clone(),
        )
    } else {
        (
            mix(&card, &bg, 0.6),
            mix(&card, &fg, 0.09),
            mix(&fg, &bg, 0.42),
            mix(&bg, "#E6E9EE", 0.45),
        )
    };
    let fill = theme["buttonFill"].as_str().unwrap_or("gradient");
    let on_primary = if fill == "gradient" { "#FFFFFF" } else { on(&primary) };
    let (r_card, r_ctl) = match theme["radius"].as_str().unwrap_or("md") {
        "none" => ("2px", "2px"),
        "sm" => ("10px", "8px"),
        "lg" => ("28px", "18px"),
        "xl" => ("36px", "22px"),
        _ => ("22px", "14px"),
    };
    let r_btn = match theme["buttons"].as_str().unwrap_or("pill") {
        "rounded" => r_ctl,
        "square" => "2px",
        _ => "999px",
    };
    let pad = match theme["density"].as_str().unwrap_or("normal") {
        "compact" => "8px",
        "airy" => "28px",
        _ => "14px",
    };
    let h = match theme["headingSize"].as_str().unwrap_or("m") {
        "s" => "0.88",
        "l" => "1.18",
        _ => "1",
    };
    let ratio = match theme["productRatio"].as_str().unwrap_or("square") {
        "portrait" => "3/4",
        "landscape" => "4/3",
        _ => "1/1",
    };
    let body_font = font_family(theme["font"].as_str().unwrap_or("tajawal"));
    let head_font = font_family(theme["headingFont"].as_str().unwrap_or("tajawal"));
    let css = format!(
        "--primary:{primary};--accent:{accent};--bg:{bg};--fg:{fg};--card:{card};--soft:{soft};--line:{line};--muted:{muted};--canvas:{canvas};\
         --on-primary:{on_primary};--on-accent:{on_accent};--r-card:{r_card};--r-ctl:{r_ctl};--r-btn:{r_btn};--radius:{r_ctl};--sec-pad:{pad};--h-scale:{h};\
         --ratio:{ratio};--cols:{cols};--mcols:{mcols};--font-body:{body_font},Tajawal,system-ui,sans-serif;--font-head:{head_font},{body_font},Tajawal,system-ui,sans-serif;",
        on_accent = on(&accent),
        cols = theme["productColumns"].as_i64().unwrap_or(4),
        mcols = theme["mobileColumns"].as_i64().unwrap_or(2),
    );
    let mut classes = vec![
        format!("fill-{fill}"),
        format!("cards-{}", theme["cards"].as_str().unwrap_or("shadow")),
        format!("hdr-{}", theme["header"].as_str().unwrap_or("pill")),
        format!("fit-{}", theme["productFit"].as_str().unwrap_or("contain")),
        format!("cols-{}", theme["productColumns"].as_i64().unwrap_or(4)),
        format!("mcols-{}", theme["mobileColumns"].as_i64().unwrap_or(2)),
    ];
    if dark {
        classes.push("is-dark".into());
    }
    if theme["headerSearch"].as_bool() == Some(false) {
        classes.push("no-search".into());
    }
    ThemeOut {
        css,
        body_class: classes.join(" "),
    }
}

/// Per-section style → class list (whitelisted values only).
pub fn section_class(style: &Value) -> String {
    let mut out = Vec::new();
    let bg = pick(&style["bg"], &SEC_BG);
    if bg != "none" {
        out.push(format!("band band-{bg}"));
    }
    let pad = pick_or(&style["pad"], &SEC_PAD, "m");
    if pad != "m" {
        out.push(format!("pad-{pad}"));
    }
    let width = pick(&style["width"], &SEC_WIDTH);
    if width != "normal" {
        out.push(format!("w-{width}"));
    }
    if pick_or(&style["align"], &["start", "center"], "start") == "center" {
        out.push("al-center".into());
    }
    if style["hideMobile"].as_bool() == Some(true) {
        out.push("hide-m".into());
    }
    if style["hideDesktop"].as_bool() == Some(true) {
        out.push("hide-d".into());
    }
    out.join(" ")
}

/// Sanitizes a section style object (kept small and whitelisted in storage too).
pub fn sanitize_style(style: &Value) -> Value {
    let mut out = Map::new();
    out.insert("bg".into(), json!(pick(&style["bg"], &SEC_BG)));
    out.insert("pad".into(), json!(pick_or(&style["pad"], &SEC_PAD, "m")));
    out.insert("width".into(), json!(pick(&style["width"], &SEC_WIDTH)));
    out.insert("align".into(), json!(pick_or(&style["align"], &["start", "center"], "start")));
    out.insert("hideMobile".into(), json!(style["hideMobile"].as_bool().unwrap_or(false)));
    out.insert("hideDesktop".into(), json!(style["hideDesktop"].as_bool().unwrap_or(false)));
    out.insert("hidden".into(), json!(style["hidden"].as_bool().unwrap_or(false)));
    Value::Object(out)
}

// ---------- template catalog ----------

static CATALOG: &str = include_str!("../store-templates.json");

fn catalog() -> &'static Vec<Value> {
    static PARSED: OnceLock<Vec<Value>> = OnceLock::new();
    PARSED.get_or_init(|| serde_json::from_str(CATALOG).expect("store-templates.json is valid JSON"))
}

fn fill_name(value: &Value, store: &str) -> Value {
    match value {
        Value::String(s) => Value::String(s.replace("{store}", store)),
        Value::Array(a) => Value::Array(a.iter().map(|v| fill_name(v, store)).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (k.clone(), fill_name(v, store))).collect()),
        other => other.clone(),
    }
}

/// All templates, personalised with the store name.
pub fn templates(store_name: &str) -> Vec<Value> {
    catalog().iter().map(|t| fill_name(t, store_name)).collect()
}

/// One template as a ready-to-use layout `{ theme, sections }`.
pub fn template_layout(id: &str, store_name: &str) -> Option<Value> {
    let t = catalog().iter().find(|t| t["id"] == id)?;
    let t = fill_name(t, store_name);
    let mut theme = t["theme"].clone();
    theme["preset"] = json!(id);
    Some(json!({ "theme": sanitize_theme(&theme, &Value::Null), "sections": t["sections"] }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_valid_and_large() {
        let all = templates("متجري");
        assert!(all.len() >= 30, "expected at least 30 templates, got {}", all.len());
        let mut ids = std::collections::HashSet::new();
        for t in &all {
            let id = t["id"].as_str().unwrap();
            assert!(ids.insert(id.to_string()), "duplicate template id {id}");
            let layout = template_layout(id, "متجري").unwrap();
            let validated = crate::api::setup::validate_layout(&layout).unwrap_or_else(|e| panic!("{id}: {e:?}"));
            assert!(!validated["sections"].as_array().unwrap().is_empty(), "{id} has no sections");
            for key in ["primary", "accent", "background", "foreground"] {
                assert!(is_hex(t["theme"]["colors"][key].as_str().unwrap_or("")), "{id}: bad {key}");
            }
        }
    }

    #[test]
    fn theme_values_are_whitelisted() {
        let theme = sanitize_theme(
            &json!({ "colors": { "primary": "red;}" }, "font": "<script>", "radius": "huge", "productColumns": 99 }),
            &Value::Null,
        );
        assert_eq!(theme["colors"]["primary"], "#0B1220");
        assert_eq!(theme["font"], "tajawal");
        assert_eq!(theme["radius"], "md");
        assert_eq!(theme["productColumns"], 4);
        let out = render(&theme);
        assert!(!out.css.contains('<') && !out.css.contains('}'));
    }

    #[test]
    fn dark_background_gets_dark_surfaces() {
        let out =
            render(&json!({ "colors": { "primary": "#C9A44C", "accent": "#C9A44C", "background": "#0E0E10", "foreground": "#F5F1E8" } }));
        assert!(out.body_class.contains("is-dark"));
        assert!(!out.css.contains("--card:#FFFFFF"));
    }

    #[test]
    fn section_class_ignores_unknown_values() {
        assert_eq!(
            section_class(&json!({ "bg": "url(x)", "width": "wide", "hideMobile": true })),
            "w-wide hide-m"
        );
    }
}
