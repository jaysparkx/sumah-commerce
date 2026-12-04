use crate::{config::Config, tenancy::StoreCache};
use sqlx::PgPool;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState(pub Arc<Inner>);

pub struct Inner {
    pub config: Config,
    pub pool: PgPool,
    pub http: reqwest::Client,
    pub stores: StoreCache,
    pub limits: crate::rate_limit::RateLimiter,
}

impl std::ops::Deref for AppState {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl AppState {
    pub fn new(config: Config, pool: PgPool) -> Self {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(3))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("http client");
        Self(Arc::new(Inner {
            config,
            pool,
            http,
            stores: StoreCache::default(),
            limits: Default::default(),
        }))
    }
}
