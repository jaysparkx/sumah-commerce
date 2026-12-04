//! In-process fixed-window rate limiting for abuse-prone endpoints (login, checkout,
//! signup). One server instance keeps its own counters; when running several
//! instances, put the same limits in the proxy as well.

use crate::{error::AppError, state::AppState};
use axum::{
    extract::{ConnectInfo, FromRequestParts},
    http::{request::Parts, StatusCode},
};
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

#[derive(Clone, Copy, Debug)]
pub struct Limit {
    pub max: u32,
    pub window: Duration,
}

impl Limit {
    pub const fn per_minute(max: u32) -> Self {
        Self {
            max,
            window: Duration::from_secs(60),
        }
    }
    pub const fn per(max: u32, seconds: u64) -> Self {
        Self {
            max,
            window: Duration::from_secs(seconds),
        }
    }
}

pub const LOGIN_PER_IP: Limit = Limit::per_minute(10);
/// Per account: slows password guessing spread across many addresses.
pub const LOGIN_PER_ACCOUNT: Limit = Limit::per(20, 15 * 60);
pub const CHECKOUT_PER_IP: Limit = Limit::per_minute(20);
pub const QUOTE_PER_IP: Limit = Limit::per_minute(240);
pub const SIGNUP_PER_IP: Limit = Limit::per(5, 60 * 60);
pub const PUBLIC_READ_PER_IP: Limit = Limit::per_minute(120);

#[derive(Default)]
pub struct RateLimiter {
    buckets: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    /// Counts one hit for `key`; returns seconds to wait when the limit is exceeded.
    pub fn hit(&self, key: &str, limit: Limit) -> Result<(), u64> {
        let now = Instant::now();
        let mut buckets = self.buckets.lock().expect("rate limiter lock");
        if buckets.len() > 100_000 {
            buckets.retain(|_, (start, _)| now.duration_since(*start) < Duration::from_secs(3600));
        }
        let entry = buckets.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0) >= limit.window {
            *entry = (now, 0);
        }
        entry.1 += 1;
        if entry.1 > limit.max {
            let wait = limit.window.saturating_sub(now.duration_since(entry.0)).as_secs().max(1);
            return Err(wait);
        }
        Ok(())
    }

    pub fn check(&self, key: &str, limit: Limit) -> Result<(), AppError> {
        self.hit(key, limit).map_err(|wait| {
            AppError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                format!(
                    "محاولات كثيرة. انتظر {} ثم أعد المحاولة.",
                    if wait >= 60 {
                        format!("{} دقيقة", wait.div_ceil(60))
                    } else {
                        format!("{wait} ثانية")
                    }
                ),
            )
        })
    }
}

/// Client address. Behind a trusted reverse proxy (`SUMAH_TRUST_PROXY=1`) the right-most
/// `X-Forwarded-For` entry is the address the proxy saw; otherwise the TCP peer is used.
pub struct ClientIp(pub String);

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = AppError;
    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        if state.config.trust_proxy {
            if let Some(ip) = parts
                .headers
                .get("x-forwarded-for")
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.rsplit(',').next())
                .map(str::trim)
                .filter(|v| !v.is_empty())
            {
                return Ok(ClientIp(ip.to_string()));
            }
        }
        let peer = parts.extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip().to_string());
        Ok(ClientIp(peer.unwrap_or_else(|| "local".into())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_after_limit_and_resets() {
        let limiter = RateLimiter::default();
        let limit = Limit {
            max: 3,
            window: Duration::from_millis(50),
        };
        assert!((0..3).all(|_| limiter.hit("k", limit).is_ok()));
        assert!(limiter.hit("k", limit).is_err());
        assert!(limiter.hit("other", limit).is_ok(), "keys are independent");
        std::thread::sleep(Duration::from_millis(60));
        assert!(limiter.hit("k", limit).is_ok(), "window resets");
    }
}
