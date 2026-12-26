#!/usr/bin/env bash
# Restore a compressed Kertex PostgreSQL backup into the postgres container.
#
# Usage:
#   ./infra/scripts/restore-db.sh <path-to-backup.sql.gz> [--yes]
#
# Safety:
#   - Validates the gzip archive before touching the database.
#   - Requires interactive 'yes' confirmation unless --yes is passed.
#   - Stops on first SQL error (ON_ERROR_STOP=1).

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup.sql.gz> [--yes]" >&2
  exit 2
fi

BACKUP_FILE="$1"
AUTO_CONFIRM="${2:-}"

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "ERROR: Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/infra/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${REPO_ROOT}/.env}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

DB_NAME="${POSTGRES_DB:-kertex}"
DB_USER="${POSTGRES_USER:-kertex}"

echo "[restore-db] Verifying backup archive integrity..."
gzip -t "${BACKUP_FILE}"

echo "[restore-db] Target database : ${DB_NAME} (user: ${DB_USER})"
echo "[restore-db] Source backup   : ${BACKUP_FILE}"
echo "[restore-db] WARNING: This will overwrite existing tables in '${DB_NAME}'."

if [[ "${AUTO_CONFIRM}" != "--yes" ]]; then
  read -r -p "Type 'yes' to continue with restore: " CONFIRM
  if [[ "${CONFIRM}" != "yes" ]]; then
    echo "[restore-db] Aborted."
    exit 1
  fi
fi

echo "[restore-db] Restoring into postgres container..."
gunzip -c "${BACKUP_FILE}" | docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
  psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}"

echo "[restore-db] Restore completed successfully."
echo "[restore-db] Recommended: restart api and worker services:"
echo "  docker compose --env-file ${ENV_FILE} -f ${COMPOSE_FILE} restart api worker"
