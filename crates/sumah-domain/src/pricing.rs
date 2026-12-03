//! Cart pricing and promotion selection. The server loads facts from the database and
//! this module decides totals; nothing here trusts client-provided prices.

#[derive(Clone, Debug)]
pub struct PricedLine {
    pub product_id: String,
    pub category_id: Option<String>,
    pub unit_price: i64,
    pub quantity: i64,
}

impl PricedLine {
    pub fn total(&self) -> i64 {
        self.unit_price.saturating_mul(self.quantity)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PromoKind {
    Percent,
    Fixed,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PromoScope {
    All,
    Category(String),
    Product(String),
}

#[derive(Clone, Debug)]
pub struct Promotion {
    pub id: String,
    pub code: Option<String>,
    pub kind: PromoKind,
    pub value: i64,
    pub scope: PromoScope,
    pub min_subtotal: i64,
}

impl Promotion {
    fn eligible_amount(&self, lines: &[PricedLine]) -> i64 {
        lines
            .iter()
            .filter(|line| match &self.scope {
                PromoScope::All => true,
                PromoScope::Category(id) => line.category_id.as_deref() == Some(id.as_str()),
                PromoScope::Product(id) => line.product_id == *id,
            })
            .map(PricedLine::total)
            .sum()
    }

    /// Discount in minor units for these lines; 0 when not applicable.
    pub fn discount_for(&self, lines: &[PricedLine]) -> i64 {
        let subtotal: i64 = lines.iter().map(PricedLine::total).sum();
        if subtotal < self.min_subtotal {
            return 0;
        }
        let eligible = self.eligible_amount(lines);
        if eligible <= 0 {
            return 0;
        }
        let raw = match self.kind {
            // Integer math, rounded down: the merchant never gives away more than configured.
            PromoKind::Percent => (i128::from(eligible) * i128::from(self.value.clamp(0, 100)) / 100) as i64,
            PromoKind::Fixed => self.value,
        };
        raw.clamp(0, eligible)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Totals {
    pub subtotal: i64,
    pub discount: i64,
    pub delivery_fee: i64,
    pub total: i64,
    pub promotion_id: Option<String>,
}

/// Picks the single best promotion: the best automatic one, unless the entered code
/// yields a strictly larger discount. Promotions never stack.
pub fn price_cart(lines: &[PricedLine], automatic: &[Promotion], code: Option<&Promotion>, delivery_fee: i64) -> Totals {
    let subtotal: i64 = lines.iter().map(PricedLine::total).sum();
    let best_auto = automatic
        .iter()
        .map(|promo| (promo.discount_for(lines), promo))
        .max_by_key(|(discount, _)| *discount)
        .filter(|(discount, _)| *discount > 0);
    let coded = code.map(|promo| (promo.discount_for(lines), promo)).filter(|(d, _)| *d > 0);
    let chosen = match (best_auto, coded) {
        (Some(auto), Some(coded)) if coded.0 > auto.0 => Some(coded),
        (Some(auto), _) => Some(auto),
        (None, coded) => coded,
    };
    let discount = chosen.map(|(discount, _)| discount).unwrap_or(0);
    Totals {
        subtotal,
        discount,
        delivery_fee,
        total: subtotal - discount + delivery_fee.max(0),
        promotion_id: chosen.map(|(_, promo)| promo.id.clone()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(product: &str, category: Option<&str>, price: i64, qty: i64) -> PricedLine {
        PricedLine {
            product_id: product.into(),
            category_id: category.map(Into::into),
            unit_price: price,
            quantity: qty,
        }
    }

    fn promo(id: &str, kind: PromoKind, value: i64, scope: PromoScope) -> Promotion {
        Promotion {
            id: id.into(),
            code: None,
            kind,
            value,
            scope,
            min_subtotal: 0,
        }
    }

    #[test]
    fn percent_rounds_down_and_respects_scope() {
        let lines = [line("a", Some("c1"), 33_333, 1), line("b", Some("c2"), 10_000, 2)];
        let p = promo("p", PromoKind::Percent, 10, PromoScope::Category("c1".into()));
        assert_eq!(p.discount_for(&lines), 3_333);
    }

    #[test]
    fn fixed_never_exceeds_eligible() {
        let lines = [line("a", None, 5_000, 1)];
        let p = promo("p", PromoKind::Fixed, 50_000, PromoScope::All);
        assert_eq!(p.discount_for(&lines), 5_000);
    }

    #[test]
    fn minimum_subtotal() {
        let lines = [line("a", None, 5_000, 1)];
        let mut p = promo("p", PromoKind::Fixed, 1_000, PromoScope::All);
        p.min_subtotal = 10_000;
        assert_eq!(p.discount_for(&lines), 0);
    }

    #[test]
    fn best_single_promotion_no_stacking() {
        let lines = [line("a", None, 100_000, 1)];
        let auto = [promo("auto", PromoKind::Percent, 5, PromoScope::All)];
        let code = promo("code", PromoKind::Fixed, 10_000, PromoScope::All);
        let totals = price_cart(&lines, &auto, Some(&code), 5_000);
        assert_eq!(totals.discount, 10_000);
        assert_eq!(totals.total, 95_000);
        assert_eq!(totals.promotion_id.as_deref(), Some("code"));

        let weak = promo("weak", PromoKind::Fixed, 1_000, PromoScope::All);
        let totals = price_cart(&lines, &auto, Some(&weak), 0);
        assert_eq!(totals.discount, 5_000);
        assert_eq!(totals.promotion_id.as_deref(), Some("auto"));
    }
}
