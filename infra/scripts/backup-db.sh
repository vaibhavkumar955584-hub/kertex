#!/usr/bin/env bash
# Daily compressed PostgreSQL backup for Kertex with retention rotation
# and optional remote copy hook.
#
# Usage:
#   ./infra/scripts/backup-db.sh
#
# Optional env vars:
#   COMPOSE_FILE       (default: infra/docker-compose.yml)
#   ENV_FILE           (default: .env)
#   BACKUP_DIR         (default: /var/backups/kertex)
#   RETENTION_DAYS     (default: 14)
#   REMOTE_BACKUP_CMD  (optional shell command receiving backup path as $1,
#                       e.g. 'rclone copy "$1" remote:kertex-backups/')

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/infra/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${REPO_ROOT}/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/kertex}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

DB_NAME="${POSTGRES_DB:-kertex}"
DB_USER="${POSTGRES_USER:-kertex}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/kertex-${DB_NAME}-${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

mkdir -p "${BACKUP_DIR}"

echo "[backup-db] Starting backup of database '${DB_NAME}' -> ${OUT_FILE}"

docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
  pg_dump -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists --no-owner --no-privileges \
  | gzip -9 > "${TMP_FILE}"

# Verify archive integrity before promoting
gzip -t "${TMP_FILE}"
mv "${TMP_FILE}" "${OUT_FILE}"
chmod 600 "${OUT_FILE}"

SIZE="$(du -h "${OUT_FILE}" | awk '{print $1}')"
echo "[backup-db] Backup complete (${SIZE}): ${OUT_FILE}"

# Retention rotation
DELETED="$(find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'kertex-*.sql.gz' -mtime +"${RETENTION_DAYS}" -print -delete | wc -l | tr -d ' ')"
echo "[backup-db] Retention rotation (>${RETENTION_DAYS} days): deleted ${DELETED} old backup(s)."

# Optional off-site copy hook
if [[ -n "${REMOTE_BACKUP_CMD:-}" ]]; then
  echo "[backup-db] Running remote backup hook..."
  bash -c "${REMOTE_BACKUP_CMD}" _ "${OUT_FILE}"
  echo "[backup-db] Remote backup hook finished."
fi
