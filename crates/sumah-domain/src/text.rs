//! Slugs and small text helpers that work for Arabic and Latin input.

/// URL slug: lowercase ASCII letters/digits and dashes. Arabic letters are kept as-is
/// (browsers percent-encode them), other symbols collapse to a single dash.
pub fn slugify(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut dash = false;
    for ch in input.trim().chars().flat_map(char::to_lowercase) {
        let keep = ch.is_ascii_alphanumeric() || ('\u{0621}'..='\u{064A}').contains(&ch) || ('\u{0660}'..='\u{0669}').contains(&ch);
        if keep {
            out.push(ch);
            dash = false;
        } else if !dash && !out.is_empty() {
            out.push('-');
            dash = true;
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    if out.is_empty() {
        "item".to_string()
    } else {
        out.chars().take(80).collect()
    }
}

/// A store subdomain: 3–48 chars, ASCII letters/digits/dashes, no leading/trailing dash.
pub fn is_valid_store_slug(slug: &str) -> bool {
    let len = slug.len();
    (3..=48).contains(&len)
        && slug.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !slug.starts_with('-')
        && !slug.ends_with('-')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        assert_eq!(slugify("iPhone 15 Pro!"), "iphone-15-pro");
        assert_eq!(slugify("  سماعة لاسلكية "), "سماعة-لاسلكية");
        assert_eq!(slugify("***"), "item");
    }

    #[test]
    fn store_slugs() {
        assert!(is_valid_store_slug("signal"));
        assert!(!is_valid_store_slug("-bad"));
        assert!(!is_valid_store_slug("UP"));
        assert!(!is_valid_store_slug("ab"));
    }
}
