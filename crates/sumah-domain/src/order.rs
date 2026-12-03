//! Order lifecycle as an explicit state machine (cash on delivery first).

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrderStatus {
    Pending,
    Confirmed,
    Preparing,
    Ready,
    OutForDelivery,
    Delivered,
    Cancelled,
    Rejected,
    Returned,
}

impl OrderStatus {
    pub const ALL: [OrderStatus; 9] = [
        Self::Pending,
        Self::Confirmed,
        Self::Preparing,
        Self::Ready,
        Self::OutForDelivery,
        Self::Delivered,
        Self::Cancelled,
        Self::Rejected,
        Self::Returned,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Confirmed => "confirmed",
            Self::Preparing => "preparing",
            Self::Ready => "ready",
            Self::OutForDelivery => "out_for_delivery",
            Self::Delivered => "delivered",
            Self::Cancelled => "cancelled",
            Self::Rejected => "rejected",
            Self::Returned => "returned",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|status| status.as_str() == value)
    }

    pub fn label_ar(self) -> &'static str {
        match self {
            Self::Pending => "بانتظار التأكيد",
            Self::Confirmed => "مؤكد",
            Self::Preparing => "قيد التجهيز",
            Self::Ready => "جاهز",
            Self::OutForDelivery => "مع المندوب",
            Self::Delivered => "تم التسليم",
            Self::Cancelled => "ملغي",
            Self::Rejected => "مرفوض",
            Self::Returned => "مرتجع",
        }
    }

    pub fn allowed_next(self) -> &'static [OrderStatus] {
        use OrderStatus::*;
        match self {
            Pending => &[Confirmed, Rejected, Cancelled],
            Confirmed => &[Preparing, Cancelled],
            Preparing => &[Ready, Cancelled],
            Ready => &[OutForDelivery, Cancelled],
            OutForDelivery => &[Delivered, Returned],
            Delivered => &[Returned],
            Cancelled | Rejected | Returned => &[],
        }
    }

    pub fn can_transition_to(self, next: OrderStatus) -> bool {
        self.allowed_next().contains(&next)
    }

    /// Entering this state puts reserved stock back on the shelf.
    pub fn releases_stock(self) -> bool {
        matches!(self, Self::Cancelled | Self::Rejected | Self::Returned)
    }

    pub fn is_open(self) -> bool {
        !matches!(self, Self::Delivered | Self::Cancelled | Self::Rejected | Self::Returned)
    }
}

#[cfg(test)]
mod tests {
    use super::OrderStatus::*;

    #[test]
    fn happy_path_is_allowed() {
        let path = [Pending, Confirmed, Preparing, Ready, OutForDelivery, Delivered];
        for pair in path.windows(2) {
            assert!(pair[0].can_transition_to(pair[1]), "{:?} -> {:?}", pair[0], pair[1]);
        }
    }

    #[test]
    fn terminal_and_skips_are_rejected() {
        assert!(!Pending.can_transition_to(Delivered));
        assert!(!Cancelled.can_transition_to(Pending));
        assert!(!Delivered.can_transition_to(Cancelled));
        assert!(Delivered.can_transition_to(Returned));
    }

    #[test]
    fn release_rules() {
        assert!(Cancelled.releases_stock() && Rejected.releases_stock() && Returned.releases_stock());
        assert!(!Delivered.releases_stock());
    }

    #[test]
    fn round_trip() {
        for status in super::OrderStatus::ALL {
            assert_eq!(super::OrderStatus::parse(status.as_str()), Some(status));
        }
    }
}
