//! Iraq-specific rules: mobile numbers and governorates.

pub const GOVERNORATES: [&str; 19] = [
    "بغداد",
    "البصرة",
    "نينوى",
    "أربيل",
    "السليمانية",
    "دهوك",
    "كركوك",
    "الأنبار",
    "ديالى",
    "صلاح الدين",
    "بابل",
    "كربلاء",
    "النجف",
    "واسط",
    "القادسية",
    "ميسان",
    "ذي قار",
    "المثنى",
    "حلبجة",
];

pub fn is_governorate(name: &str) -> bool {
    GOVERNORATES.contains(&name)
}

/// Normalises an Iraqi mobile number to the local `07XXXXXXXXX` form.
/// Accepts Arabic-Indic digits, spaces, dashes and the +964 / 00964 prefixes.
pub fn normalize_mobile(input: &str) -> Option<String> {
    let mut digits = String::with_capacity(16);
    for ch in input.chars() {
        let mapped = match ch {
            '0'..='9' => Some(ch),
            '٠'..='٩' => char::from_digit(ch as u32 - '٠' as u32, 10),
            '۰'..='۹' => char::from_digit(ch as u32 - '۰' as u32, 10),
            ' ' | '-' | '+' | '(' | ')' => None,
            _ => return None,
        };
        if let Some(d) = mapped {
            digits.push(d);
        }
    }
    let local = if let Some(rest) = digits.strip_prefix("00964") {
        format!("0{rest}")
    } else if let Some(rest) = digits.strip_prefix("964") {
        format!("0{rest}")
    } else if digits.len() == 10 && digits.starts_with('7') {
        format!("0{digits}")
    } else {
        digits
    };
    (local.len() == 11 && local.starts_with("07")).then_some(local)
}

/// `07XXXXXXXXX` → `9647XXXXXXXXX` for wa.me links.
pub fn whatsapp_number(local: &str) -> String {
    local
        .strip_prefix('0')
        .map(|rest| format!("964{rest}"))
        .unwrap_or_else(|| local.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_common_forms() {
        assert_eq!(normalize_mobile("0770 123 4567").as_deref(), Some("07701234567"));
        assert_eq!(normalize_mobile("+964 770 123 4567").as_deref(), Some("07701234567"));
        assert_eq!(normalize_mobile("00964-7701234567").as_deref(), Some("07701234567"));
        assert_eq!(normalize_mobile("٠٧٧٠١٢٣٤٥٦٧").as_deref(), Some("07701234567"));
        assert_eq!(normalize_mobile("7701234567").as_deref(), Some("07701234567"));
        assert_eq!(normalize_mobile("0612345678"), None);
        assert_eq!(normalize_mobile("abc"), None);
    }

    #[test]
    fn whatsapp_format() {
        assert_eq!(whatsapp_number("07701234567"), "9647701234567");
    }
}
