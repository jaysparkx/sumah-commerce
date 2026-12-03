//! Connection pool and the tenant transaction helper. Every tenant query runs inside
//! `tenant_tx`, which sets `app.store_id` so row-level security applies.

use sqlx::{postgres::PgPoolOptions, PgPool, Postgres, Transaction};
use std::time::Duration;
use uuid::Uuid;

pub type Tx = Transaction<'static, Postgres>;

pub async fn connect(url: &str) -> anyhow::Result<PgPool> {
    Ok(PgPoolOptions::new()
        .max_connections(32)
        .acquire_timeout(Duration::from_secs(3))
        .idle_timeout(Duration::from_secs(300))
        .connect(url)
        .await?)
}

/// Row-level security is part of tenant isolation, and PostgreSQL superusers (or roles
/// with BYPASSRLS) skip it entirely, so the server refuses to run as such a role.
pub async fn ensure_rls_applies(pool: &PgPool) -> anyhow::Result<()> {
    let (superuser, bypass): (bool, bool) = sqlx::query_as("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        .fetch_one(pool)
        .await?;
    if (superuser || bypass) && std::env::var("SUMAH_ALLOW_RLS_BYPASS").as_deref() != Ok("1") {
        anyhow::bail!(
            "the database role is a superuser or has BYPASSRLS, which disables tenant row-level security; \
             connect with a normal role that owns the database (see README)"
        );
    }
    Ok(())
}

pub async fn migrate(pool: &PgPool) -> anyhow::Result<()> {
    sqlx::migrate!("../../migrations").run(pool).await?;
    Ok(())
}

pub async fn tenant_tx(pool: &PgPool, store_id: Uuid) -> Result<Tx, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT set_config('app.store_id', $1, true)")
        .bind(store_id.to_string())
        .execute(&mut *tx)
        .await?;
    Ok(tx)
}
