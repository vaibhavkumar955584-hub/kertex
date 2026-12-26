# Kertex Production Deployment Guide

This guide covers deploying Kertex on a self-hosted Ubuntu LTS VPS using `infra/docker-compose.yml`, plus a **$0 no-VPS alternative** (Vercel + Neon + GitHub Actions).

> **Security rule:** Never commit real credentials or `.env` files to git. Only variable **names** are listed below.

---

## 1. Prerequisites (Ubuntu LTS VPS)

- **OS:** Ubuntu 22.04 LTS or 24.04 LTS (`x86_64` or `arm64`)
- **Sizing:** Minimum `2 vCPU / 4 GB RAM / 40 GB SSD` (`4 vCPU / 8 GB RAM` recommended for concurrent Node.js builds)
- **Access:** Non-root admin user with `sudo` and SSH key authentication
- **Software:** Docker Engine + Docker Compose plugin (`docker compose version`), `git`, `ufw`, `curl`

---

## 2. Two Domains & Wildcard DNS

Use **two separate domains** so untrusted user sites run on an isolated origin from the Kertex dashboard and session cookies:

| Purpose | Example | DNS Record |
| --- | --- | --- |
| Control plane (Dashboard + API) | `app.example.com` | `A` → `<VPS_PUBLIC_IP>` |
| Deployed user sites (Wildcard) | `*.example-sites.com` | `A` → `<VPS_PUBLIC_IP>` |

Caddy obtains a wildcard TLS certificate for `*.example-sites.com` via **DNS-01 challenge**, so you also need a scoped DNS API token (e.g., Cloudflare API token with `Zone:DNS:Edit` on `example-sites.com`).

---

## 3. Environment Configuration (`.env`)

Copy the template and lock permissions immediately:

```bash
cp .env.example .env
chmod 600 .env
```

Required and optional environment variable **names**:

| Variable | Required | Description |
| --- | --- | --- |
| `APP_DOMAIN` | Yes | Control plane hostname (e.g. `app.example.com`) |
| `SITES_DOMAIN` | Yes | Base domain for wildcard user sites (e.g. `example-sites.com`) |
| `ACME_EMAIL` | Recommended | Contact email for Let's Encrypt / ZeroSSL certificates |
| `DNS_PROVIDER` | Optional | Caddy DNS plugin build arg (default: `cloudflare`) |
| `DNS_API_TOKEN` | Yes | Scoped DNS API token for wildcard TLS DNS-01 challenge |
| `POSTGRES_DB` | Yes | PostgreSQL database name (default: `kertex`) |
| `POSTGRES_USER` | Yes | PostgreSQL username (default: `kertex`) |
| `POSTGRES_PASSWORD` | Yes | Strong random password for PostgreSQL |
| `REDIS_URL` | Yes | Internal Redis URL (`redis://redis:6379`) |
| `KERTEX_QUEUE_MODE` | Yes | Set to `redis` in production |
| `KERTEX_SITES_ROOT` | Yes | Host path for published sites (default: `/srv/sites`) |
| `KERTEX_UPLOADS_DIR` | Yes | Container path for CLI zip uploads (`/srv/uploads`) |
| `KERTEX_BUILD_IMAGE` | Yes | Runner image tag (`kertex-builder:latest`) |
| `KERTEX_BUILD_NETWORK` | Yes | Isolated build network (`kertex-build-net`) |
| `ENCRYPTION_KEY` | Yes | 32-byte base64 key for AES-256-GCM env var encryption |
| `SESSION_SECRET` | Yes | Random secret for HMAC-SHA256 session cookie signing |
| `KERTEX_INVITE_ONLY` | Optional | `true` to restrict signup/login to invited users |
| `GITHUB_APP_ID` | Optional | GitHub App ID |
| `GITHUB_APP_CLIENT_ID` | Optional | GitHub OAuth / App client ID |
| `GITHUB_APP_CLIENT_SECRET` | Optional | GitHub OAuth / App client secret |
| `GITHUB_WEBHOOK_SECRET` | Optional | HMAC-SHA256 secret for GitHub webhooks |
| `GITHUB_PRIVATE_KEY_PATH` | Optional | Read-only path to GitHub App `.pem` key inside container |
| `GITHUB_CALLBACK_URL` | Optional | `https://<APP_DOMAIN>/api/auth/github/callback` |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth client ID (if using Google sign-in on dashboard) |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | Optional | `https://<APP_DOMAIN>/api/auth/google/callback` |

Generate strong secrets safely:

```bash
openssl rand -base64 32   # use for ENCRYPTION_KEY
openssl rand -hex 32      # use for SESSION_SECRET, POSTGRES_PASSWORD, GITHUB_WEBHOOK_SECRET
```

---

## 4. OAuth & Webhook Callback URLs

Configure these exact URLs in your provider dashboards:

- **GitHub OAuth / App**
  - Authorization callback URL: `https://<APP_DOMAIN>/api/auth/github/callback`
  - Webhook URL: `https://<APP_DOMAIN>/api/webhooks/github`
  - Webhook content type: `application/json` (signed with `GITHUB_WEBHOOK_SECRET`)
- **Google OAuth (Dashboard)**
  - Authorized JavaScript origin: `https://<APP_DOMAIN>`
  - Authorized redirect URI: `https://<APP_DOMAIN>/api/auth/google/callback`

---

## 5. Bootstrap VPS & Network Isolation

Run as a non-root sudo user:

```bash
chmod +x infra/scripts/*.sh
./infra/scripts/vps-setup.sh
```

What `vps-setup.sh` configures:
1. Verifies Docker Engine and Docker Compose plugin.
2. Configures **UFW** to allow **only** `22/tcp`, `80/tcp`, and `443/tcp`.
3. Creates `/srv/sites` and `/var/backups/kertex`.
4. Enforces `chmod 600 .env`.
5. Creates the isolated `kertex-build-net` bridge network and idempotently applies **`DOCKER-USER` iptables `DROP` rules** blocking build containers from reaching:
   - `10.0.0.0/8`
   - `172.16.0.0/12`
   - `192.168.0.0/16`
   - `169.254.169.254/32` (cloud instance metadata)

Enable UFW after confirming SSH works:

```bash
sudo ufw enable
```

---

## 6. Build & Launch Production Stack

```bash
# 1. Build the ephemeral Node.js build runner image
docker build -t kertex-builder:latest infra/build-image

# 2. Build and start all services (edge + egress + internal networks)
docker compose --env-file .env -f infra/docker-compose.yml up -d --build

# 3. Verify container status and health
docker compose --env-file .env -f infra/docker-compose.yml ps
```

Network guarantees:
- **Only `caddy`** publishes host ports (`80`, `443`).
- **`api`** has **no Docker socket** and sits on `internal` + `egress` (for GitHub OAuth).
- **`worker`** mounts `/var/run/docker.sock` solely to launch hardened containers on `kertex-build-net`.
- **`postgres`** and **`redis`** sit strictly on `internal: true` with zero published ports and zero internet egress.

*(If migrating existing data from Neon Postgres, follow [infra/docs/data-migration-plan.md](infra/docs/data-migration-plan.md) before pointing `APP_DOMAIN` at the VPS.)*

---

## 7. Automated Backups, Restore Drill & Health Monitoring

Install cron jobs (`crontab -e`):

```cron
# Daily compressed PostgreSQL backup at 03:15 UTC (14-day retention)
15 3 * * * /opt/kertex/infra/scripts/backup-db.sh >> /var/log/kertex-backup.log 2>&1

# Container health & disk threshold check every 5 minutes
*/5 * * * * /opt/kertex/infra/scripts/health-check.sh >> /var/log/kertex-health.log 2>&1
```

Optional environment hooks:
- `REMOTE_BACKUP_CMD` in `backup-db.sh` (e.g. `rclone copy "$1" remote:kertex-backups/`) for off-site backups.
- `ALERT_WEBHOOK_URL`, `DISK_WARN_PCT` (default `80`), `DISK_CRIT_PCT` (default `90`) in `health-check.sh`.

### Tested Restore Drill

Always test restores on a schedule so you know backups work:

```bash
# 1. Run a fresh backup
./infra/scripts/backup-db.sh

# 2. Restore (validates gzip integrity and prompts for 'yes' confirmation)
./infra/scripts/restore-db.sh /var/backups/kertex/kertex-kertex-YYYYMMDDTHHMMSSZ.sql.gz

# 3. Restart API and worker after restore
docker compose --env-file .env -f infra/docker-compose.yml restart api worker
```

---

## 8. Rollback Procedure

1. **App rollback (code/image issue):**
   ```bash
   git checkout <previous-stable-tag-or-sha>
   docker compose --env-file .env -f infra/docker-compose.yml up -d --build
   ```
2. **Database rollback:** Restore the latest pre-upgrade archive with `./infra/scripts/restore-db.sh <backup.sql.gz>` and restart `api` + `worker`.
3. **DNS / Neon cutover rollback:** If rolling back from a fresh VPS cutover to Vercel + Neon, revert the OAuth callback/webhook URLs to Vercel and unset `NEXT_PUBLIC_API_URL`. Because Neon stays read-only for 7+ days post-cutover, rollback is instant and lossless.

---

## 9. $0 No-VPS Alternative (Vercel + Neon + GitHub Actions)

If you want to run Kertex for free with zero server maintenance:

1. **Frontend & preview API:** Deploy `dashboard/` on **Vercel** (`Root Directory: dashboard`). Leave `NEXT_PUBLIC_API_URL` unset to use the built-in Next.js API routes.
2. **Database:** Provision a free **Neon Postgres** database and set `DATABASE_URL`, `ENCRYPTION_KEY`, and OAuth env vars in Vercel Project Settings.
3. **CI:** Keep `.github/workflows/ci.yml` enabled on **GitHub Actions** to run `mvn -B test` (all 4 Java modules), `dashboard` typecheck + build, and Compose/script checks on every push and PR.
4. **Tradeoff:** This mode supports lightweight inspection, Error Explainer, Readiness Score, Compare view, and sandboxed raw static preview — full isolated Docker builds (`npm run build` in containers), Redis Streams live daemon queues, and wildcard custom domains require the self-hosted VPS stack above.
