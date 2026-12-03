//! Money is an integer count of minor units plus a currency. IQD has no minor unit,
//! USD uses cents. Values of different currencies can never be combined.

use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Currency {
    #[serde(rename = "IQD")]
    Iqd,
    #[serde(rename = "USD")]
    Usd,
}

impl Currency {
    pub fn parse(code: &str) -> Option<Self> {
        match code {
            "IQD" => Some(Self::Iqd),
            "USD" => Some(Self::Usd),
            _ => None,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Self::Iqd => "IQD",
            Self::Usd => "USD",
        }
    }

    pub fn minor_digits(self) -> u32 {
        match self {
            Self::Iqd => 0,
            Self::Usd => 2,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Money {
    pub minor: i64,
    pub currency: Currency,
}

impl Money {
    pub fn new(minor: i64, currency: Currency) -> Self {
        Self { minor, currency }
    }

    /// Adds two amounts of the same currency; `None` on currency mismatch or overflow.
    pub fn checked_add(self, other: Money) -> Option<Money> {
        (self.currency == other.currency)
            .then(|| self.minor.checked_add(other.minor))
            .flatten()
            .map(|minor| Money::new(minor, self.currency))
    }

    /// Human formatting with Western digits and grouping: `25,000 د.ع`, `$12.50`.
    pub fn display(self) -> String {
        format_minor(self.minor, self.currency)
    }
}

impl fmt::Display for Money {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.display())
    }
}

fn group(digits: &str) -> String {
    let mut out = String::with_capacity(digits.len() + digits.len() / 3);
    for (index, ch) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

pub fn format_minor(minor: i64, currency: Currency) -> String {
    let sign = if minor < 0 { "-" } else { "" };
    let abs = minor.unsigned_abs();
    match currency {
        Currency::Iqd => format!("{sign}{} د.ع", group(&abs.to_string())),
        Currency::Usd => format!("{sign}${}.{:02}", group(&(abs / 100).to_string()), abs % 100),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_iqd_and_usd() {
        assert_eq!(format_minor(1_500_000, Currency::Iqd), "1,500,000 د.ع");
        assert_eq!(format_minor(250, Currency::Iqd), "250 د.ع");
        assert_eq!(format_minor(123_456, Currency::Usd), "$1,234.56");
        assert_eq!(format_minor(5, Currency::Usd), "$0.05");
        assert_eq!(format_minor(-25_000, Currency::Iqd), "-25,000 د.ع");
    }

    #[test]
    fn refuses_mixed_currency() {
        let iqd = Money::new(1000, Currency::Iqd);
        let usd = Money::new(1000, Currency::Usd);
        assert_eq!(iqd.checked_add(usd), None);
        assert_eq!(iqd.checked_add(iqd).map(|m| m.minor), Some(2000));
    }
}
