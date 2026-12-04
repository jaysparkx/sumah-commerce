//! `sumah` — SUMAH Commerce server.
//!
//! ```text
//! sumah serve       run the HTTP server (migrates first)
//! sumah migrate     apply database migrations
//! sumah seed-demo   create the demo stores with synthetic data
//! sumah import-legacy --source URL [--media-dir DIR] [--dry-run]   import the previous SUMAH Store
//! ```

use sumah_server::{app, config, db, seed, state::AppState};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "sumah=info,tower_http=warn".into()))
        .init();
    let config = config::Config::from_env()?;
    let pool = db::connect(&config.database_url).await?;
    match std::env::args().nth(1).as_deref().unwrap_or("serve") {
        "migrate" => db::migrate(&pool).await,
        "seed-demo" => {
            db::migrate(&pool).await?;
            seed::run(&AppState::new(config, pool)).await
        }
        "import-legacy" => {
            db::ensure_rls_applies(&pool).await?;
            db::migrate(&pool).await?;
            let args: Vec<String> = std::env::args().skip(2).collect();
            let options = sumah_server::legacy::parse_args(&args)?;
            let reports = sumah_server::legacy::run(&AppState::new(config, pool), options).await?;
            println!("imported {} store(s)", reports.len());
            Ok(())
        }
        "serve" => {
            db::ensure_rls_applies(&pool).await?;
            db::migrate(&pool).await?;
            serve(AppState::new(config, pool)).await
        }
        other => anyhow::bail!("unknown command `{other}` (use serve | migrate | seed-demo)"),
    }
}

async fn serve(state: AppState) -> anyhow::Result<()> {
    let listen = state.config.listen;
    let listener = tokio::net::TcpListener::bind(listen).await?;
    tracing::info!("SUMAH Commerce listening on http://{listen}");
    axum::serve(listener, app(state).into_make_service_with_connect_info::<std::net::SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
