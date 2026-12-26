# Platter — Infrastructure Inventory & Recovery Runbook

> **Purpose:** Single source of truth for every external service, host setting,
> secret, and wiring rule required for Platter to run in production—and
> exact steps to rebuild or replace any component if an account or provider is
> cut off.

---

## 1. End-to-End Dependency Map

```text
Namecheap (domain registration: useplatter.ca)
  └─ Nameservers ─▶ Cloudflare (DNS, TLS, WAF, rate limits)
                      └─ Cloudflare Tunnel (outbound from VPS, zero inbound app ports)
                           └─ OVHcloud VPS (/opt/platter, Docker Compose)
                                ├─ cloudflared container ──▶ http://frontend:80
                                ├─ frontend (Nginx + built React)
                                │    ├─ /api/*, /health ──▶ http://backend:8000
                                │    └─ /build.json     ──▶ provenance check by CI
                                └─ backend (FastAPI + Uvicorn)
                                     ├─ Neon Postgres (DATABASE_URL via -pooler)
                                     ├─ Cloudflare R2 (private bucket, S3 API)
                                     ├─ Anthropic API (claude-haiku-5-5)
                                     └─ USDA FoodData Central (reserved for M2)

GitHub (source + Actions CI/CD) ──▶ GHCR (private container images) ──▶ SSH deploy to VPS
```

---

## 2. Complete Service & Configuration Inventory

Every item below was verified against `.github/workflows/deploy.yml`,
`deploy/docker-compose.prod.yml`, `deploy/remote-deploy.sh`,
`deploy/nginx.conf`, `deploy/README.md`, `.env.example`, and `app/`.

### 2.1 Domain Registrar — Namecheap

| Item | Required Setup | Where Referenced |
|---|---|---|
| Domain | `useplatter.ca` | `docs/Architecture.md`, `.github/workflows/deploy.yml` |
| Nameservers | Pointed to Cloudflare's assigned authoritative nameservers | `docs/Architecture.md` |
| Email / contact | Waitlist `mailto:` uses `hello@useplatter.ca` (requires email routing/MX if receiving replies) | `frontend/src/PublicAccessGate.tsx` |

> **Important:** Keep domain registration separate from hosting/DNS so losing a VPS or Cloudflare account does not lose domain ownership.

---

### 2.2 Edge, DNS & Tunnel — Cloudflare

| Item                | Required Setup                                                                                                                                     | Where Referenced                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Authoritative DNS   | `useplatter.ca` (proxied CNAME created by Cloudflare Tunnel)                                                                                       | `docs/Architecture.md`                                     |
| SSL/TLS mode        | Full / Strict HTTPS at Cloudflare edge; origin inside Tunnel is HTTP (`http://frontend:80`)                                                        | `docs/Architecture.md`, `deploy/nginx.conf`                |
| WAF & upload limits | Rate-limiting on `/api/upload` and auth endpoints; request body ≥ 16 MiB (API max upload is 15 MiB)                                                | `docs/Architecture.md`, `app/main.py`, `deploy/nginx.conf` |
| Cloudflare Tunnel   | One Tunnel for production; public hostname `useplatter.ca` → `http://frontend:80`                                                                  | `deploy/README.md`, `deploy/docker-compose.prod.yml`       |
| Tunnel container    | `cloudflare/cloudflared:${CLOUDFLARED_VERSION}` running `tunnel --no-autoupdate run --token ${CLOUDFLARE_TUNNEL_TOKEN}` on Docker `tunnel` network | `deploy/docker-compose.prod.yml`                           |

> **Critical wiring rule:** The Tunnel target **must** be `http://frontend:80` (Docker service name on the `tunnel` network), not `localhost:8080` or `backend:8000`.

---

### 2.3 Object Storage — Cloudflare R2

| Item | Required Setup | Where Referenced |
|---|---|---|
| Bucket | Private bucket matching `R2_BUCKET_NAME` (never public) | `docs/Architecture.md`, `app/storage.py` |
| S3 API credentials | R2 API token with Object Read & Write permissions on that bucket | `app/storage.py` |
| Endpoint | `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` (`region_name="auto"`, `signature_version="s3v4"`) | `app/storage.py` |
| Key layout | `users/{user_id}/meals/{meal_id}/{original\|thumbnail}.{ext}` | `app/storage.py` |
| Required env vars | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | `deploy/docker-compose.prod.yml` |

---

### 2.4 Database — Neon Postgres

| Item | Required Setup | Where Referenced |
|---|---|---|
| Production DB | Postgres database with migrations from `app/migrations/` applied | `app/migrate.py`, `app/migrations/` |
| Pooled connection | `DATABASE_URL` using Neon's `-pooler` endpoint (`?sslmode=require`). `app/db.py` sets `prepare_threshold=None` for PgBouncer compatibility. | `app/db.py`, `.env.example` |
| Direct (unpooled) connection | `DATABASE_URL_UNPOOLED` (optional in `.env`, required for direct `migrate.py` runs outside PgBouncer) | `.env.example`, `deploy/README.md` |
| Branches | `production` (live) and `platter-test` with DB `platter_test` (automated backend pytest suite via `app/scripts/run_test_db.ps1`) | `app/scripts/run_test_db.ps1` |
| Schema tracking | `schema_migrations` table managed by `app/migrate.py` | `app/migrate.py` |

> **Caveat in current codebase:** `app/migrate.py` reads `DATABASE_URL` only (not `DATABASE_URL_UNPOOLED`), so `deploy/remote-deploy.sh` runs migrations against `DATABASE_URL`. If a future migration uses DDL incompatible with transaction pooling, override `DATABASE_URL` with `DATABASE_URL_UNPOOLED` when running `migrate.py`.

---

### 2.5 VPS Host — OVHcloud Linux VM

| Item | Required Setup | Where Referenced |
|---|---|---|
| OS & runtime | Linux VM with Docker Engine + Docker Compose v2 plugin (`docker compose`) | `deploy/README.md`, `deploy/remote-deploy.sh` |
| App directory | `/opt/platter` (or `DEPLOY_PATH` in workflow) containing `/opt/platter/.env` and `/opt/platter/deploy/` | `.github/workflows/deploy.yml`, `deploy/README.md` |
| Host-only `.env` | `/opt/platter/.env`, permissions `0600`, owned by deploy user, outside Git | `deploy/README.md` |
| GHCR auth on VPS | `docker login ghcr.io` using a GitHub user/PAT with `read:packages` | `deploy/README.md` |
| SSH access for CI | Deploy user (`DEPLOY_USER`) with public key matching GitHub secret `DEPLOY_SSH_KEY` | `.github/workflows/deploy.yml` |
| Firewall (UFW) | Allow SSH only; keep `80`, `443`, `8000` closed publicly (Tunnel connects outbound) | `docs/Architecture.md`, `docs/LOOK_INTO.md` |
| Legacy cleanup | No `/opt/platter/docker-compose.yml` at root (`remote-deploy.sh` deletes it) | `deploy/remote-deploy.sh` |

---

### 2.6 Source, CI/CD & Container Registry — GitHub + GHCR

| Item | Required Setup | Where Referenced |
|---|---|---|
| Trigger | Push to `main` runs `.github/workflows/deploy.yml` | `.github/workflows/deploy.yml` |
| Built images | `ghcr.io/<owner>/platter-backend:<git_sha>` and `ghcr.io/<owner>/platter-frontend:<git_sha>` | `.github/workflows/deploy.yml` |
| Frontend build args | `VITE_API_URL=` (empty), `VITE_PUBLIC_ACCESS_GATE=false`, `BUILD_SHA=<git_sha>` | `.github/workflows/deploy.yml`, `frontend/Dockerfile` |
| GitHub repo secrets | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` | `.github/workflows/deploy.yml`, `deploy/README.md` |
| GitHub permissions | `contents: read`, `packages: write` (uses `GITHUB_TOKEN`) | `.github/workflows/deploy.yml` |
| Deploy verification | Polls `https://useplatter.ca/build.json` for `{"git_sha":"<git_sha>"}` | `.github/workflows/deploy.yml`, `deploy/nginx.conf` |

---

### 2.7 External APIs & App Secrets

| Variable | Purpose | Failure Behavior if Cut Off |
|---|---|---|
| `JWT_SECRET` | Signs/verifies HS256 user session JWTs (`7` day expiry). Changing it logs all users out. | Users get `401` and must log in again. |
| `ANTHROPIC_API_KEY` | Vision analysis (`claude-haiku-5-5`) in `app/graph/nodes.py` | Storage gate fails **open** (OpenCV checks only); `nutrition_ready` fails **closed** (`false`). Uploads still succeed. |
| `USDA_API_KEY` | Reserved for M2 nutrition lookup. **Required** at startup by `deploy/docker-compose.prod.yml` (`:?`). | Stack fails to start if missing/empty in `.env`. |
| `UVICORN_WORKERS`, `DB_POOL_MIN_SIZE`, `DB_POOL_MAX_SIZE` | Worker count & per-worker psycopg pool bounds (`.env.example`: `2`, `0`, `3`) | Stack fails to start if `UVICORN_WORKERS` or `DB_POOL_MAX_SIZE` is unset. |

#### Complete `/opt/platter/.env` Checklist (Production)

All variables below are required by `deploy/docker-compose.prod.yml` (unless noted optional):

```env
# Image pins (CLOUDFLARED_VERSION is required in .env; BACKEND_IMAGE and
# FRONTEND_IMAGE are overridden by remote-deploy.sh on CI deploys, but keeping
# the last known-good SHA in .env lets manual `docker compose up` work)
BACKEND_IMAGE=ghcr.io/<owner>/platter-backend:<COMMIT_SHA>
FRONTEND_IMAGE=ghcr.io/<owner>/platter-frontend:<COMMIT_SHA>
CLOUDFLARED_VERSION=<pinned-tag>
CLOUDFLARE_TUNNEL_TOKEN=<tunnel-token>

# Database
DATABASE_URL=postgresql://<user>:<password>@<pooled-neon-host>/<db>?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://<user>:<password>@<direct-neon-host>/<db>?sslmode=require

# App & APIs
JWT_SECRET=<long-random-secret>
ANTHROPIC_API_KEY=<anthropic-key>
USDA_API_KEY=<usda-key>

# Object Storage (R2)
R2_ACCOUNT_ID=<cloudflare-account-id>
R2_ACCESS_KEY_ID=<r2-access-key-id>
R2_SECRET_ACCESS_KEY=<r2-secret-access-key>
R2_BUCKET_NAME=<private-bucket-name>

# Runtime sizing
UVICORN_WORKERS=2
DB_POOL_MIN_SIZE=0
DB_POOL_MAX_SIZE=3

# Optional resource caps (defaults shown)
BACKEND_MEMORY_LIMIT=2g
BACKEND_CPU_LIMIT=2.0
FRONTEND_MEMORY_LIMIT=256m
FRONTEND_CPU_LIMIT=0.5
CLOUDFLARED_MEMORY_LIMIT=128m
CLOUDFLARED_CPU_LIMIT=0.25
```

---

## 3. "What If Service X Gets Cut Off?" — Recovery Playbooks

### Scenario A: OVHcloud VPS is lost, suspended, or wiped

**Impact:** Entire app (`useplatter.ca`) goes offline (`502`/Tunnel disconnected). Database (Neon) and images (R2) remain intact.

**How to rebuild on ANY Linux VPS (Ubuntu/Debian):**

1. Install Docker Engine + Docker Compose plugin (`docker compose version`).
2. Create deploy user and directory `/opt/platter/deploy`.
3. Harden SSH + firewall (UFW allow SSH only; no inbound `80`/`443`/`8000` needed).
4. Authenticate Docker to GHCR as the deploy user: `docker login ghcr.io` (with `read:packages` token).
5. Restore `/opt/platter/.env` (`chmod 600`) from your offline password manager/vault.
6. Update GitHub repository secrets if IP/host/key changed:
   - `DEPLOY_HOST` = new VPS IP/hostname

1. - `DEPLOY_KNOWN_HOSTS` = output of `ssh-keyscan -H <new-host>`
   - `DEPLOY_USER` / `DEPLOY_SSH_KEY` (if rotated)
2. Push to `main` or re-run `.github/workflows/deploy.yml` in GitHub Actions. CI copies `deploy/*`, pulls images from GHCR, runs `migrate.py`, starts `cloudflared` + `frontend` + `backend`, and verifies `https://useplatter.ca/build.json`.

---

### Scenario B: Neon Postgres is cut off or needs migration to another Postgres host

**Impact:** Login, signup, meal list, and uploads fail (`500`/`503`).

**What any replacement Postgres needs:**

- PostgreSQL (standard Postgres, no Neon-specific SQL extensions are required by `app/migrations/`).
- Two connection strings (or one direct URL if not using PgBouncer):
  - `DATABASE_URL` (pooled or direct)
  - `DATABASE_URL_UNPOOLED` (direct, for backups and non-pooled migrations)

**How to restore:**

1. Provision a new Postgres instance (new Neon project, Supabase, RDS, or self-hosted Postgres).
2. If you have a `pg_dump` backup, restore it with `pg_restore` / `psql` (this preserves users, meals, `meal_id` sequence, and `meal_images.object_key` mappings).
3. If starting an empty database, run `python migrate.py` from `backend`—**and purge the old R2** `users/` **prefix first** (otherwise new `meal_id`s starting at `1` will collide with old R2 objects; see `app/scripts/reset_dev_db.py`).
4. Update `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in `/opt/platter/.env` on the VPS and restart:
   ```bash
   docker compose --project-name platter --env-file /opt/platter/.env -f /opt/platter/deploy/docker-compose.prod.yml up -d --force-recreate backend
   ```

---

### Scenario C: Cloudflare account (DNS + Tunnel + R2) is cut off

Because Cloudflare currently hosts **three** pieces (DNS/edge, Tunnel, and R2), losing the Cloudflare account affects all three unless separated.

**Recovery steps:**

1. **DNS / Edge:**
   - Log into **Namecheap** (domain registrar) and point `useplatter.ca` nameservers either to a new Cloudflare account or another DNS provider (e.g., Porkbun/Bunny/Route 53/Namecheap BasicDNS).
   - If moving off Cloudflare Tunnel temporarily, point an `A` record to the VPS public IP, open ports `80`/`443` in UFW, and terminate TLS with Caddy or Certbot in front of `frontend:80` (remembering `client_max_body_size 16m` and `proxy_request_buffering off` from `deploy/nginx.conf`).
   - If moving to a new Cloudflare account, recreate the Tunnel, point `useplatter.ca` → `http://frontend:80`, and update `CLOUDFLARE_TUNNEL_TOKEN` in `/opt/platter/.env`.
2. **Object Storage (R2):**
   - Recreate a private bucket in a new R2 account (or any S3-compatible provider like Backblaze B2, AWS S3, or MinIO).
   - Restore backed-up objects preserving the exact keys (`users/{user_id}/meals/{meal_id}/...`).
   - Update `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` in `/opt/platter/.env`.
   - **Note if leaving R2:** `app/storage.py` currently builds the endpoint as `https://{account_id}.r2.cloudflarestorage.com`. To use non-R2 S3 storage, add an `S3_ENDPOINT_URL` env var in `app/storage.py` and `deploy/docker-compose.prod.yml`.

---

### Scenario D: Anthropic or USDA API key is revoked / cut off

- **Anthropic (**`ANTHROPIC_API_KEY`**):** Uploads continue working (R2 storage + OpenCV technical checks still run), but `nutrition_ready` stays `false` and `visible_foods` is skipped. Replace `ANTHROPIC_API_KEY` in `/opt/platter/.env` and recreate `backend`.
- **USDA (**`USDA_API_KEY`**):** Not yet called in M1, **but required to be non-empty** by `deploy/docker-compose.prod.yml`. Keep a valid key (or temporary placeholder until M2 is enabled) in `/opt/platter/.env`.

---

### Scenario E: GitHub / GHCR is unavailable or rate-limited

**Impact:** Automated deploys on push to `main` stop. Running containers on the VPS keep running unaffected.

**Workaround:** Build images locally or on the VPS from a repo clone (`docker build ./app`, `docker build --build-arg VITE_API_URL= --build-arg VITE_PUBLIC_ACCESS_GATE=false --build-arg BUILD_SHA=$(git rev-parse HEAD) ./frontend`) and pass those local image tags to `deploy/remote-deploy.sh`.

---

## 4. What You Must Back Up Outside Your Providers

If any account is locked, you cannot recover data stored only inside that account. Keep these **outside** OVHcloud, Cloudflare, Neon, and GitHub:

1. **Secrets Escrow (Password Manager / Encrypted Vault):**
   - Full copy of `/opt/platter/.env`
   - GitHub Actions deploy SSH private key (`DEPLOY_SSH_KEY`) and GHCR `read:packages` PAT
   - Registrar login (Namecheap) with hardware/TOTP 2FA recovery codes
   - Pinned `CLOUDFLARED_VERSION` and last known-good `BACKEND_IMAGE` / `FRONTEND_IMAGE` SHAs
2. **Database Backups (off-Neon):**
   - Periodic `pg_dump -Fc "$DATABASE_URL_UNPOOLED" > platter_YYYYMMDD.dump` stored off-host (not only Neon snapshots/branches).
3. **Object Storage Backups (off-R2):**
   - Periodic `rclone sync` / `aws s3 sync` of `R2_BUCKET_NAME` to a second location (e.g., local encrypted drive or secondary S3 bucket) so `meal_images.object_key` rows remain valid if R2 is lost.
4. **Test DB Verification:**
   - Periodic check that `platter-test` Neon branch still exists (`app/scripts/run_test_db.ps1`) or can be recreated with:
   `npx.cmd -y neonctl@latest branches create --name platter-test --parent production --schema-only --no-secrets`
