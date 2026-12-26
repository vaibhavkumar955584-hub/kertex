# Kertex Data Migration Plan: Neon Postgres -> Self-Hosted VPS PostgreSQL

This runbook describes the **zero-loss cutover** from the hosted Neon Postgres database (`kertex`) used by the Vercel preview app to the self-hosted PostgreSQL 16 container on your VPS (`infra/docker-compose.yml`).

> **Rule:** Keep `dashboard/src/app/api/**` on Vercel **untouched and online** until the VPS stack passes full end-to-end smoke verification.

## 1. Schema Alignment (Flyway `V1` - `V3`)

Before migrating any data, start the VPS PostgreSQL container and let the Spring Boot API apply Flyway migrations (`V1__init.sql`, `V2__phase6_user_status.sql`, `V3__diagnosis_json.sql`) automatically on first boot.

| Table | Purpose | Migration | Notes |
| --- | --- | --- | --- |
| `users` | Accounts & status (`ACTIVE`/`SUSPENDED`) | `V1`, `V2` | `status` defaults to `ACTIVE` |
| `installations` | GitHub App installations | `V1` | References `users(id)` |
| `projects` | Project config, slug, framework, repo | `V1` | Unique `slug` |
| `env_vars` | AES-GCM encrypted project env vars | `V1` | Requires the **same** `ENCRYPTION_KEY` on VPS |
| `deployments` | Build history, status, `diagnosis_json` | `V1`, `V3` | Unique `(project_id, seq)` |
| `project_current` | Live deployment pointer & `pinned` flag | `V1` | References `deployments(id)` |
| `build_logs` | Line-numbered stdout/stderr logs | `V1` | Identity sequence must be synced after import |
| `webhook_deliveries` | Idempotent GitHub webhook log | `V1` | Primary key `delivery_id` |
| `device_codes` | CLI device-code login flow | `V1` | Short-lived rows; safe to omit or copy |
| `cli_tokens` | Hashed CLI bearer tokens | `V1` | Copy to preserve active CLI logins |

> **Important:** Reuse the exact same 32-byte base64 `ENCRYPTION_KEY` on the VPS so existing `env_vars` rows decrypt cleanly.

## 2. Pre-Cutover Checklist

1. Confirm VPS stack is bootstrapped (`./infra/scripts/vps-setup.sh`) and `.env` is `chmod 600`.
2. Ensure `infra/docker-compose.yml` is up with **Flyway applied** (`V1`, `V2`, `V3` recorded in `flyway_schema_history`).
3. Take a fresh backup of both Neon Postgres and the target VPS database before touching data.
4. Temporarily pause new writes during the cutover window (or enable `KERTEX_INVITE_ONLY=true` / announce a brief maintenance window).

## 3. Export Data from Neon (`pg_dump --data-only`)

Run from a trusted admin workstation with `NEON_DATABASE_URL` set (never commit dumps to git):

```bash
export NEON_DATABASE_URL="postgres://<user>:<pass>@<neon-host>/kertex?sslmode=require"

pg_dump "${NEON_DATABASE_URL}" \
  --data-only \
  --no-owner \
  --no-privileges \
  --disable-triggers \
  --column-inserts \
  --exclude-table=flyway_schema_history \
  --table=users \
  --table=installations \
  --table=projects \
  --table=env_vars \
  --table=deployments \
  --table=project_current \
  --table=build_logs \
  --table=webhook_deliveries \
  --table=device_codes \
  --table=cli_tokens \
  > /tmp/kertex-neon-data.sql
```

Verify the dump is non-empty and contains expected row counts:

```bash
ls -lh /tmp/kertex-neon-data.sql
grep -c '^INSERT INTO' /tmp/kertex-neon-data.sql
```

## 4. Import into Self-Hosted VPS PostgreSQL

Copy `/tmp/kertex-neon-data.sql` over SSH (`chmod 600`) and load it inside a single transaction with `ON_ERROR_STOP=1`:

```bash
scp /tmp/kertex-neon-data.sql <user>@<vps>:/tmp/kertex-neon-data.sql

ssh <user>@<vps> '
  set -euo pipefail
  cd /opt/kertex
  docker compose --env-file .env -f infra/docker-compose.yml stop api worker
  docker compose --env-file .env -f infra/docker-compose.yml exec -T postgres \
    psql -v ON_ERROR_STOP=1 --single-transaction -U "${POSTGRES_USER:-kertex}" -d "${POSTGRES_DB:-kertex}" \
    < /tmp/kertex-neon-data.sql
  # Resync identity sequence on build_logs
  docker compose --env-file .env -f infra/docker-compose.yml exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-kertex}" -d "${POSTGRES_DB:-kertex}" \
    -c "SELECT setval(pg_get_serial_sequence('\''build_logs'\'', '\''id'\''), COALESCE((SELECT MAX(id) FROM build_logs), 1), true);"
  rm -f /tmp/kertex-neon-data.sql
  docker compose --env-file .env -f infra/docker-compose.yml start api worker
'
```

## 5. Row-Count Verification & VPS Smoke Proof

Compare row counts between Neon and VPS for every table:

```sql
SELECT 'users' AS tbl, COUNT(*) FROM users
UNION ALL SELECT 'installations', COUNT(*) FROM installations
UNION ALL SELECT 'projects', COUNT(*) FROM projects
UNION ALL SELECT 'env_vars', COUNT(*) FROM env_vars
UNION ALL SELECT 'deployments', COUNT(*) FROM deployments
UNION ALL SELECT 'project_current', COUNT(*) FROM project_current
UNION ALL SELECT 'build_logs', COUNT(*) FROM build_logs
UNION ALL SELECT 'webhook_deliveries', COUNT(*) FROM webhook_deliveries
UNION ALL SELECT 'cli_tokens', COUNT(*) FROM cli_tokens;
```

Then run a full smoke test against the VPS control plane (`https://app.example.com`):
- GitHub OAuth sign-in, logout, and CSRF protection on mutating requests.
- Listing migrated projects and confirming an encrypted env var decrypts cleanly (without printing its secret).
- Triggering one real build from a Vite test repo -> verify live URL `https://<slug>.<SITES_DOMAIN>` serves over HTTPS with SPA fallback.
- Running `./infra/scripts/health-check.sh` and `./infra/scripts/backup-db.sh`.

## 6. Cutover & Vercel Cleanup

Only **after** step 5 passes completely:
1. Update the GitHub App webhook URL and OAuth callback URL to point to `https://<APP_DOMAIN>/api/...`.
2. Switch `NEXT_PUBLIC_API_URL` on the dashboard to `https://<APP_DOMAIN>` and redeploy.
3. Verify live traffic is hitting the VPS API and zero new writes reach Neon.
4. Keep Neon intact (read-only) for at least **7 days** as a rollback safety net.
5. In a follow-up PR, remove the duplicate `dashboard/src/app/api/**` routes now served by the Spring Boot API.

## 7. Rollback Plan

If any critical issue occurs during or after cutover:
1. Revert the GitHub App webhook URL and OAuth callback URL back to the Vercel deployment.
2. Unset/revert `NEXT_PUBLIC_API_URL` on Vercel so the dashboard uses its original API routes against Neon Postgres.
3. Because Neon was never wiped or mutated during export, rollback is instant and lossless.
4. On the VPS, inspect logs (`docker compose logs api worker caddy`) or restore the pre-cutover snapshot using `./infra/scripts/restore-db.sh <backup.sql.gz>`.
