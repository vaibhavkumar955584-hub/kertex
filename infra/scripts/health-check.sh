#!/usr/bin/env bash
# Kertex production health & disk space check.
# Intended to run periodically via cron (e.g. every 5 minutes).
#
# Usage:
#   ./infra/scripts/health-check.sh
#
# Optional env vars:
#   COMPOSE_FILE       (default: infra/docker-compose.yml)
#   ENV_FILE           (default: .env)
#   SITES_ROOT         (default: /srv/sites)
#   DISK_WARN_PCT      (default: 80)
#   DISK_CRIT_PCT      (default: 90)
#   ALERT_WEBHOOK_URL  (optional HTTP endpoint to POST JSON alerts to)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/infra/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${REPO_ROOT}/.env}"
SITES_ROOT="${SITES_ROOT:-/srv/sites}"
DISK_WARN_PCT="${DISK_WARN_PCT:-80}"
DISK_CRIT_PCT="${DISK_CRIT_PCT:-90}"

EXIT_CODE=0
ALERTS=()

add_alert() {
  local level="$1"
  local msg="$2"
  printf '[health-check] %s: %s\n' "${level}" "${msg}" >&2
  ALERTS+=("${level}: ${msg}")
  if [[ "${level}" == "CRITICAL" ]]; then
    EXIT_CODE=2
  elif [[ "${level}" == "WARNING" && "${EXIT_CODE}" -lt 1 ]]; then
    EXIT_CODE=1
  fi
}

# 1. Container health check
EXPECTED_SERVICES=(caddy dashboard api worker postgres redis)
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  for svc in "${EXPECTED_SERVICES[@]}"; do
    CID="$(docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" ps -q "${svc}" 2>/dev/null || true)"
    if [[ -z "${CID}" ]]; then
      add_alert "CRITICAL" "Service '${svc}' has no running container."
      continue
    fi
    STATE="$(docker inspect --format '{{.State.Status}}' "${CID}")"
    HEALTH="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "${CID}")"
    if [[ "${STATE}" != "running" ]]; then
      add_alert "CRITICAL" "Service '${svc}' is in state '${STATE}'."
    elif [[ "${HEALTH}" == "unhealthy" ]]; then
      add_alert "CRITICAL" "Service '${svc}' healthcheck is 'unhealthy'."
    else
      printf '[health-check] OK: %s (state=%s, health=%s)\n' "${svc}" "${STATE}" "${HEALTH}"
    fi
  done
else
  add_alert "CRITICAL" "Docker daemon is not reachable."
fi

# 2. Disk usage checks
check_disk() {
  local target="$1"
  if [[ ! -d "${target}" ]]; then
    return
  fi
  local used_pct
  used_pct="$(df -P "${target}" | awk 'NR==2 {gsub(/%/, "", $5); print $5}')"
  if [[ "${used_pct}" -ge "${DISK_CRIT_PCT}" ]]; then
    add_alert "CRITICAL" "Disk usage on '${target}' is ${used_pct}% (>= ${DISK_CRIT_PCT}%)."
  elif [[ "${used_pct}" -ge "${DISK_WARN_PCT}" ]]; then
    add_alert "WARNING" "Disk usage on '${target}' is ${used_pct}% (>= ${DISK_WARN_PCT}%)."
  else
    printf '[health-check] OK: disk %s at %s%%\n' "${target}" "${used_pct}"
  fi
}

check_disk "/"
if [[ "${SITES_ROOT}" != "/" ]]; then
  check_disk "${SITES_ROOT}"
fi

# 3. Optional webhook alert
if [[ "${#ALERTS[@]}" -gt 0 && -n "${ALERT_WEBHOOK_URL:-}" ]]; then
  PAYLOAD="$(printf '%s\n' "${ALERTS[@]}" | tr '\n' ' ' | sed 's/"/\\"/g')"
  curl -fsS -X POST -H "Content-Type: application/json" \
    -d "{\"text\":\"Kertex health check alert: ${PAYLOAD}\"}" \
    "${ALERT_WEBHOOK_URL}" >/dev/null || true
fi

exit "${EXIT_CODE}"
