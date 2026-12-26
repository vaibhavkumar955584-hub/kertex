# Kertex

> **Deploy your frontend, and if it fails, understand why.**

[![CI](https://github.com/vaibh/Kertex/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

A self-hosted, Vercel-like frontend deployment platform built for students, indie developers, and small teams.

## What's Live on Vercel vs. Self-Hosted VPS

| Capability | Vercel Preview (`kertex.vercel.app`) | Self-Hosted VPS (`infra/docker-compose.yml`) |
| --- | --- | --- |
| **Frontend Dashboard** | Live (Next.js 15 + Neon Postgres) | Live (internal container behind Caddy TLS) |
| **Control Plane API** | Next.js `dashboard/src/app/api/**` routes (kept online until cutover) | Spring Boot 3 API (`api/`, internal, no Docker socket) |
| **Build Execution** | Lightweight raw static preview (sandboxed iframe + strict CSP, no `allow-same-origin`) | Full isolated Docker build runner (`worker/`, `kertex-builder`, `kertex-build-net`) |
| **Queue & Live Logs** | Serverless request/response | Redis 7 Streams (`kertex:builds`, `kertex:results`, SSE log streaming) |
| **Wildcard HTTPS & Atomic Publish** | Preview proxy route | Caddy (`xcaddy` DNS-01) serving `/srv/sites/{slug}/current` |
| **Backups & Monitoring** | Managed by Neon | `backup-db.sh`, `restore-db.sh`, `health-check.sh` |

See [data-migration-plan.md](infra/docs/data-migration-plan.md) for the zero-loss cutover plan from Neon Postgres to self-hosted PostgreSQL.

## Phase 0–5 Status

| Phase | Scope | Status |
| --- | --- | --- |
| **Phase 0** | Architecture, repo layout, shared `common/` enums & `QueueContract` | Complete |
| **Phase 1** | Security hardening (CSRF double-submit, rate limiting, cross-user isolation, sandboxed raw serving, fail-closed `ENCRYPTION_KEY`, `DOCKER-USER` iptables isolation) | Complete |
| **Phase 2** | Control plane API, Flyway migrations (`V1`–`V3`), Redis Streams wiring, Neon → VPS migration runbook | Complete |
| **Phase 3** | GitHub App OAuth, signed webhook idempotency, monotonic `project_current` & pinned rollback | Complete |
| **Phase 4** | Deterministic 10-rule `ErrorExplainer`, secret-redacted AI-Agent Fix Prompt, Dashboard UI | Complete |
| **Phase 5** | `kertex` CLI + safe zip upload, GitHub Actions CI (`.github/workflows/ci.yml`), VPS ops scripts & docs | Complete |

## Architecture

```mermaid
flowchart LR
    User["User / Browser / CLI"] -->|"HTTPS 80/443"| Caddy["Caddy Edge Proxy (edge + internal)"]
    Caddy -->|"app.example.com /api/*"| API["Spring Boot API (internal, no Docker socket)"]
    Caddy -->|"app.example.com /*"| Dashboard["Next.js Dashboard (internal)"]
    Caddy -->|"*.example-sites.com (read-only)"| Sites["/srv/sites/{slug}/current"]
    API --> DB["PostgreSQL 16 (internal)"]
    API --> Redis["Redis 7 AOF (internal)"]
    Worker["Java Build Worker (internal)"] --> DB
    Worker --> Redis
    Worker -->|"Atomic publish"| Sites
    Worker -->|"docker-cli via socket"| BuildNet["Isolated Build Container (kertex-build-net)"]
```

- **Only Caddy** exposes ports `80` and `443` on the host.
- **API** never receives the Docker socket and enforces auth, zip-slip validation, concurrency limits, and account suspension guards.
- **Worker** mounts `/var/run/docker.sock` solely to launch hardened, ephemeral Node.js build containers (`--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--user 1000:1000`, CPU/memory/PID limits, isolated network blocking private IPs and `169.254.169.254`).
- **PostgreSQL** and **Redis** live exclusively on the `internal: true` Docker bridge network with no published ports.

## Roadmap / All 7 Phases

- [x] **Phase 1 — Core Build Worker & Local Caddy**: shallow git clone, framework detection, safe tar packer/extractor, hardened Docker build runner, atomic publisher, deterministic `ErrorExplainer` & `ErrorPromptExporter`.
- [x] **Phase 2 — Control Plane API & Persistence**: Spring Boot 3 REST API, Flyway migrations, PostgreSQL schema, deployments, projects, and dev auth profile.
- [x] **Phase 3 — GitHub App & Webhooks**: GitHub App integration, webhook signature verification, push-to-deploy triggers.
- [x] **Phase 4 — Environment Variables & Dashboard**: AES-encrypted project env vars, Next.js 15 dashboard UI (projects, new project, overview, deployment detail with AI-agent fix prompt, settings).
- [x] **Phase 5 — `kertex` CLI & Direct Upload**: multipart zip upload endpoint (`POST /api/projects/{id}/deployments/upload`) with `SafeZipValidator` (zip-slip, absolute paths, symlinks, file count & unpacked size caps) and CLI workflow.
- [x] **Phase 6 — Hardening & Safety Guards**: account suspend switch (`403 USER_SUSPENDED`), per-user concurrency limits (`429 CONCURRENCY_LIMIT_EXCEEDED`), invite-only flag (`kertex.invite-only`), `COMMIT_NOT_FOUND` detection, configurable `KERTEX_BUILD_NETWORK`, hostile-input tests.
- [x] **Phase 7 — Production VPS Deployment, Backups & Monitoring**: production `docker-compose.yml` (`edge` + `internal` networks), `xcaddy` wildcard TLS, service Dockerfiles, `vps-setup.sh`, `backup-db.sh`, `restore-db.sh`, `health-check.sh`.

## Local Dev Quick Start

### 1. Build the isolated runner image
```bash
docker build -t kertex-builder:latest infra/build-image
```

### 2. Start local Caddy
```bash
docker compose -f infra/docker-compose.local.yml up -d caddy
```

### 3. Build & test the Java modules
```bash
mvn test package
```

### 4. Deploy a public Vite repository with the worker
```bash
java -jar worker/target/kertex-worker-0.1.0-SNAPSHOT.jar \
  --repo https://github.com/<owner>/<vite-repo>.git \
  --slug demo-vite \
  --sites-root _sites
```

Open `http://demo-vite.localhost:8088` in your browser (and refresh on a client-side route like `/about`).
If a build fails, Kertex prints a plain-language diagnosis and a **secret-redacted AI-Agent Fix Prompt** you can paste straight into your coding agent.

### 5. Run the Dashboard locally (optional)
```bash
cd dashboard
npm install
npm run dev
```

## `kertex` CLI Reference

| Command | Description |
| --- | --- |
| `kertex login` | Authenticate via the device-code flow (`PENDING`/`APPROVED`/`DENIED`/`EXPIRED`) and save the token to `~/.kertex/token` (owner-only perms; also honors `KERTEX_TOKEN`). |
| `kertex link` | Link the current directory to a Kertex project slug (writes `.kertex.json`). |
| `kertex deploy` | Safely zip the project directory (skipping `node_modules`, `.git`, `.env*`, symlinks; enforcing 20,000 files / 250 MB limits), upload via `POST /api/projects/{id}/deployments/upload` (`trigger=cli`), and stream logs (Ctrl+C stops following without failing the build). |
| `kertex ls` | List deployments for the linked project. |
| `kertex logs <deployment-id>` | Stream build logs via SSE (`GET /api/deployments/{id}/logs/stream`). |
| `kertex explain <deployment-id> [--agent] [--format md|json]` | Show the plain-language failure diagnosis or secret-redacted AI-Agent Fix Prompt. |
| `kertex env add <KEY> <VALUE>` | Add an encrypted environment variable to the linked project. |
| `kertex rollback <deployment-id>` | Atomically re-point `current` to a previous successful deployment. |

## Production VPS Deployment

### 1. Configure `.env`
```bash
cp .env.example .env
# Edit .env with your domains, strong POSTGRES_PASSWORD, 32-byte base64 ENCRYPTION_KEY,
# and DNS_API_TOKEN (e.g. Cloudflare API token with Zone:DNS:Edit).
chmod 600 .env
```

### 2. Bootstrap the VPS (Ubuntu 22.04 / 24.04 LTS)
Run as a non-root sudo user:
```bash
chmod +x infra/scripts/*.sh
./infra/scripts/vps-setup.sh
```
This checks Docker/Compose, configures UFW to allow **only** `22/tcp`, `80/tcp`, and `443/tcp`, creates `/srv/sites` and `/var/backups/kertex`, verifies `.env` is `chmod 600`, and creates `kertex-build-net` with `DOCKER-USER` iptables rules blocking RFC1918 subnets and `169.254.169.254`.

### 3. Build the runner image & launch the stack
```bash
docker build -t kertex-builder:latest infra/build-image
docker compose --env-file .env -f infra/docker-compose.yml up -d --build
```

To use a DNS provider other than Cloudflare for wildcard TLS:
```bash
DNS_PROVIDER=route53 docker compose --env-file .env -f infra/docker-compose.yml build caddy
```
(Update the `dns` directive in `infra/caddy/Caddyfile` to match your provider.)

### 4. Backups, Restore & Monitoring

Run daily PostgreSQL backups and frequent health/disk checks via cron (`crontab -e`):
```cron
# Daily compressed DB backup at 03:15 UTC (14-day retention)
15 3 * * * /opt/kertex/infra/scripts/backup-db.sh >> /var/log/kertex-backup.log 2>&1

# Health & disk space check every 5 minutes
*/5 * * * * /opt/kertex/infra/scripts/health-check.sh >> /var/log/kertex-health.log 2>&1
```

To restore a backup (verifies gzip integrity and prompts for confirmation):
```bash
./infra/scripts/restore-db.sh /var/backups/kertex/kertex-kertex-YYYYMMDDTHHMMSSZ.sql.gz
```
Optional env hooks:
- `REMOTE_BACKUP_CMD` in `backup-db.sh` (e.g., `rclone copy "$1" remote:kertex-backups/`).
- `ALERT_WEBHOOK_URL`, `DISK_WARN_PCT` (default `80`), `DISK_CRIT_PCT` (default `90`) in `health-check.sh`.

## Repository Layout
- `common/` — shared enums, slug validator, deterministic 10-rule `ErrorExplainer`, `ErrorPromptExporter`
- `worker/` — shallow git clone, framework detection, safe tar packer/extractor, hardened Docker build runner, atomic publisher
- `api/` — Spring Boot 3 REST API, Flyway migrations, `SafeZipValidator`, Phase 6 security guards
- `dashboard/` — Next.js 15 frontend dashboard
- `cli/` — `kertex` command-line client
- `infra/` — production & local Docker Compose, Caddyfiles, Dockerfiles, build image, VPS ops scripts
- `screens/` — 6 Stitch HTML design screens (`landing`, `projects`, `new-project`, `project-overview`, `deployment-detail`, `settings`)
