//! Runtime configuration from environment variables (see `.env.example`).

use std::{env, net::SocketAddr, path::PathBuf};

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub listen: SocketAddr,
    /// Hostname suffix for stores, e.g. `localhost` → `signal.localhost`.
    pub store_domain: String,
    /// The platform (marketing / signup) host name, e.g. `localhost`.
    pub platform_host: String,
    /// Public port appended to generated URLs (`:8080`), empty for 80/443.
    pub public_port: String,
    pub https: bool,
    pub media_dir: PathBuf,
    pub admin_dir: PathBuf,
    pub static_dir: PathBuf,
    pub demo: bool,
    pub open_signup: bool,
    /// Trust the right-most X-Forwarded-For entry (set behind Caddy or another proxy).
    pub trust_proxy: bool,
    pub core: Option<CoreConfig>,
}

#[derive(Clone, Debug)]
pub struct CoreConfig {
    pub origin: String,
    pub domain_key: String,
    pub identity_key: String,
    pub provision_key: String,
    pub summary_key: String,
}

fn var(name: &str, default: &str) -> String {
    env::var(name).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_string())
}

fn flag(name: &str) -> bool {
    matches!(env::var(name).as_deref(), Ok("1" | "true"))
}

fn hex_key(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .filter(|k| k.len() == 64 && k.bytes().all(|b| b.is_ascii_hexdigit()))
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let database_url = env::var("DATABASE_URL").map_err(|_| anyhow::anyhow!("DATABASE_URL is required"))?;
        let listen: SocketAddr = var("SUMAH_LISTEN", "127.0.0.1:8080").parse()?;
        let core = match (
            hex_key("SUMAH_DOMAIN_RESOLUTION_KEY"),
            hex_key("SUMAH_STORE_IDENTITY_KEY"),
            hex_key("SUMAH_WORKSPACE_PROVISION_KEY"),
            hex_key("SUMAH_STORE_SUMMARY_KEY"),
        ) {
            (Some(domain_key), Some(identity_key), Some(provision_key), Some(summary_key)) => Some(CoreConfig {
                origin: var("SUMAH_CORE_ORIGIN", "http://127.0.0.1:4000"),
                domain_key,
                identity_key,
                provision_key,
                summary_key,
            }),
            _ => None,
        };
        let root = PathBuf::from(var("SUMAH_ROOT", "."));
        Ok(Self {
            database_url,
            public_port: var("SUMAH_PUBLIC_PORT", &listen.port().to_string()),
            listen,
            store_domain: var("SUMAH_STORE_DOMAIN", "localhost"),
            platform_host: var("SUMAH_PLATFORM_HOST", "localhost"),
            https: flag("SUMAH_HTTPS"),
            media_dir: PathBuf::from(var("SUMAH_MEDIA_DIR", root.join("data/media").to_str().unwrap_or("data/media"))),
            admin_dir: root.join("admin/dist"),
            static_dir: root.join("crates/sumah-server/static"),
            demo: flag("SUMAH_DEMO"),
            open_signup: flag("SUMAH_OPEN_SIGNUP"),
            trust_proxy: flag("SUMAH_TRUST_PROXY"),
            core,
        })
    }

    pub fn origin_for(&self, host: &str) -> String {
        let scheme = if self.https { "https" } else { "http" };
        match self.public_port.as_str() {
            "" | "80" | "443" => format!("{scheme}://{host}"),
            port => format!("{scheme}://{host}:{port}"),
        }
    }

    pub fn store_hostname(&self, slug: &str) -> String {
        format!("{slug}.{}", self.store_domain)
    }
}
