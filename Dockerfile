# --- admin SPA ---
FROM node:22-alpine AS admin
WORKDIR /app/admin
COPY admin/package.json admin/package-lock.json ./
RUN npm ci --ignore-scripts
COPY admin/ ./
RUN npm run build

# --- server ---
FROM rust:1.97-slim AS server
WORKDIR /app
COPY Cargo.toml Cargo.lock rustfmt.toml ./
COPY crates crates
COPY migrations migrations
RUN cargo build --release --locked

# --- runtime: one small binary + static files ---
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 sumah
WORKDIR /srv/sumah
COPY --from=server /app/target/release/sumah /usr/local/bin/sumah
COPY crates/sumah-server/static crates/sumah-server/static
COPY --from=admin /app/admin/dist admin/dist
COPY --from=admin /app/admin/node_modules/@fontsource/tajawal/files /tmp/fonts
RUN mkdir -p crates/sumah-server/static/fonts data/media \
 && cp /tmp/fonts/tajawal-*-normal.woff2 crates/sumah-server/static/fonts/ && rm -rf /tmp/fonts \
 && chown -R sumah data
USER sumah
ENV SUMAH_LISTEN=0.0.0.0:8080 SUMAH_ROOT=/srv/sumah SUMAH_MEDIA_DIR=/srv/sumah/data/media
EXPOSE 8080
CMD ["sumah", "serve"]
