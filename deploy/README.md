# Deploying SUMAH Commerce on the SUMAH server (Coolify + Traefik + SUMAH Core)

The server runs Coolify. Its Traefik proxy sits on the `coolify` network, and SUMAH Core (`sumah-core-api`) runs on `sumah-private`.

SUMAH Commerce runs as its own Compose project, `sumah-commerce`, made of:
- the app container;
- its own PostgreSQL;
- a media volume.

Routing works like this:
- **`store.<domain>`** (the merchant portal) and the **merchant subdomains** are routed to the app by Traefik labels with priority 1000.
- **The previous store's routers** have priority 1 (merchants) or the default priority (`store.`), so the new routers win.
- **The root domain** belongs to SUMAH Core's website and is never touched.

All commands below run on the server as a user in the `docker` group, from `~/sumah-commerce/deploy`. Below, `compose` means:

```bash
docker compose -p sumah-commerce --env-file .env.server -f compose.coolify.yml
```

## 1. Settings (`.env.server`, mode 600, never committed)

| Variable | Value |
|---|---|
| `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` | Random 48-hex strings |
| `SUMAH_STORE_DOMAIN` | `sumahtrust.com` |
| `SUMAH_PLATFORM_HOST` | `store.sumahtrust.com` |
| `SUMAH_CORE_ORIGIN` | `http://sumah-core-api:4000` |
| `SUMAH_DOMAIN_RESOLUTION_KEY`, `SUMAH_STORE_IDENTITY_KEY`, `SUMAH_WORKSPACE_PROVISION_KEY`, `SUMAH_STORE_SUMMARY_KEY` | The same values Core uses |
| `MERCHANT_RULE` | The merchant `HostRegexp` rule (same as the previous store's file router) |
| `TRAEFIK_ENABLE` | `false` until the switch |
| `SUMAH_CORE_ALIAS` | `sumah-commerce-web` until the switch, then `sumah-store-web` (Core calls `http://sumah-store-web:3001`) |
| `CERT_RESOLVER` | `letsencrypt` |
| `SUMAH_DEMO` | `1` shows the demo-dashboard buttons for the seeded demo stores (`compose run --rm sumah sumah seed-demo`); never applies to Core-managed stores |

## 2. Build and start privately

The server is shared, so cap the build at one core:

```bash
DOCKER_BUILDKIT=0 docker build --cpuset-cpus=1 --memory=3g -t sumah-commerce:latest ~/sumah-commerce
compose up -d
compose ps
```

The app answers only inside Docker networks at this point.

## 3. Back up the previous store, then import it

```bash
# previous store: database + media (admin role of its PostgreSQL)
docker exec sumah-postgres pg_dump -U <admin> -Fc sumah_store > ~/sumah-backups/<stamp>/sumah_store.dump
docker run --rm -v sumah-media:/m:ro alpine tar -C /m -cf - . > ~/sumah-backups/<stamp>/sumah-media.tar
```

Restore that dump into a scratch database in the new PostgreSQL, then import from it. The dump is read without touching the old database.

```bash
compose exec -T postgres createdb -U postgres legacy_store
compose exec -T postgres pg_restore -U postgres --no-owner -d legacy_store < ~/sumah-backups/<stamp>/sumah_store.dump
compose run --rm -v sumah-media:/legacy-media:ro sumah sumah import-legacy \
  --source postgresql://postgres:$POSTGRES_PASSWORD@sumah-commerce-db:5432/legacy_store --media-dir /legacy-media
```

The import prints `OK` per store when order counts and totals match. Any `MISMATCH` rolls that store back.

## 4. Switch

```bash
sed -i 's/^TRAEFIK_ENABLE=.*/TRAEFIK_ENABLE=true/; s/^SUMAH_CORE_ALIAS=.*/SUMAH_CORE_ALIAS=sumah-store-web/' .env.server
docker stop <old sumah-store-web container>   # frees the sumah-store-web alias; NOT removed
compose up -d sumah                            # recreated with routers + Core alias
```

Then verify:
- `https://store.sumahtrust.com/` and a merchant site such as `https://100.sumahtrust.com/` load;
- `/health` returns ok;
- logging in through the portal works.

## 5. Rollback (about a minute)

```bash
sed -i 's/^TRAEFIK_ENABLE=.*/TRAEFIK_ENABLE=false/; s/^SUMAH_CORE_ALIAS=.*/SUMAH_CORE_ALIAS=sumah-commerce-web/' .env.server
compose up -d sumah
docker start <old sumah-store-web container>
```

The previous store's database and media were never modified, so it resumes exactly where it stopped. Orders placed on the new store while it was live stay in the new database.

## 6. Backups of the new store

```bash
SUMAH_COMPOSE="docker compose -p sumah-commerce --env-file .env.server -f compose.coolify.yml" \
  ~/sumah-commerce/scripts/backup.sh ~/sumah-backups/commerce
```

Schedule it with `crontab -e`, for example daily at 03:00:

```cron
0 3 * * * cd ~/sumah-commerce/deploy && SUMAH_COMPOSE="docker compose -p sumah-commerce --env-file .env.server -f compose.coolify.yml" ~/sumah-commerce/scripts/backup.sh ~/sumah-backups/commerce >> ~/sumah-backups/backup.log 2>&1
```

Copy the backups off the server regularly.
