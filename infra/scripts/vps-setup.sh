#!/usr/bin/env bash
# Kertex VPS bootstrap script (Ubuntu 22.04 / 24.04 LTS)
#
# Run as a non-root admin user with sudo privileges:
#   chmod +x infra/scripts/vps-setup.sh
#   ./infra/scripts/vps-setup.sh
#
# What this script does:
#   1. Verifies you are running as a non-root admin user (warns if root).
#   2. Checks for Docker Engine and Docker Compose plugin (installs instructions if missing).
#   3. Configures UFW to allow ONLY SSH (22/tcp), HTTP (80/tcp), and HTTPS (443/tcp).
#   4. Creates /srv/sites and /var/backups/kertex directories.
#   5. Verifies .env exists and enforces chmod 600.
#   6. Creates the isolated Docker build network (kertex-build-net) and prints/applies
#      DOCKER-USER iptables rules blocking RFC1918 and cloud metadata (169.254.169.254).

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env"
SITES_ROOT="${KERTEX_SITES_ROOT:-/srv/sites}"
BACKUP_DIR="${KERTEX_BACKUP_DIR:-/var/backups/kertex}"
BUILD_NETWORK="${KERTEX_BUILD_NETWORK:-kertex-build-net}"
BUILD_SUBNET="${KERTEX_BUILD_SUBNET:-172.30.0.0/24}"

log()  { printf '[kertex-setup] %s\n' "$*"; }
warn() { printf '[kertex-setup] WARNING: %s\n' "$*" >&2; }

# 1. Non-root admin check
if [[ "${EUID}" -eq 0 ]]; then
  warn "You are running as root. Best practice is to run as a non-root sudo user."
else
  if ! command -v sudo >/dev/null 2>&1; then
    echo "ERROR: sudo is required when running as a non-root user." >&2
    exit 1
  fi
  log "Running as non-root user: ${USER}"
fi

SUDO=""
if [[ "${EUID}" -ne 0 ]]; then
  SUDO="sudo"
fi

# 2. Docker Engine & Compose check
if ! command -v docker >/dev/null 2>&1; then
  log "Docker not found. Install Docker Engine with:"
  cat <<'EOF'
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER"
  # Then log out and back in before re-running this script.
EOF
  exit 1
fi

log "Docker found: $(docker --version)"

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: Docker Compose plugin ('docker compose') is not available." >&2
  echo "Install it via: sudo apt-get update && sudo apt-get install -y docker-compose-plugin" >&2
  exit 1
fi
log "Docker Compose found: $(docker compose version)"

# 3. UFW firewall (allow ONLY 22, 80, 443)
if command -v ufw >/dev/null 2>&1; then
  log "Configuring UFW firewall (allowing only 22/tcp, 80/tcp, 443/tcp)..."
  ${SUDO} ufw default deny incoming
  ${SUDO} ufw default allow outgoing
  ${SUDO} ufw allow 22/tcp comment 'SSH'
  ${SUDO} ufw allow 80/tcp comment 'HTTP (Caddy)'
  ${SUDO} ufw allow 443/tcp comment 'HTTPS (Caddy)'
  if ${SUDO} ufw status | grep -q "Status: inactive"; then
    warn "UFW is currently inactive. Enable it after confirming SSH access:"
    echo "  sudo ufw enable"
  else
    log "UFW is active."
    ${SUDO} ufw status verbose
  fi
else
  warn "ufw is not installed. Install with: sudo apt-get install -y ufw"
fi

# 4. Directories for sites and DB backups
log "Ensuring directories exist: ${SITES_ROOT}, ${BACKUP_DIR}"
${SUDO} mkdir -p "${SITES_ROOT}" "${BACKUP_DIR}"
if [[ "${EUID}" -ne 0 ]]; then
  ${SUDO} chown -R "${USER}:${USER}" "${SITES_ROOT}" "${BACKUP_DIR}" || true
fi

# 5. .env permissions check (chmod 600)
if [[ -f "${ENV_FILE}" ]]; then
  PERMS="$(stat -c '%a' "${ENV_FILE}" 2>/dev/null || stat -f '%Lp' "${ENV_FILE}" 2>/dev/null || echo 'unknown')"
  if [[ "${PERMS}" != "600" ]]; then
    log "Hardening permissions on ${ENV_FILE} (${PERMS} -> 600)"
    chmod 600 "${ENV_FILE}"
  else
    log ".env permissions are already 600."
  fi
else
  warn "${ENV_FILE} not found. Copy .env.example to .env, fill secrets, then run: chmod 600 .env"
fi

# 6. Isolated build network blocking RFC1918 and cloud metadata (169.254.169.254)
if docker network inspect "${BUILD_NETWORK}" >/dev/null 2>&1; then
  log "Docker build network '${BUILD_NETWORK}' already exists."
else
  log "Creating isolated Docker build network '${BUILD_NETWORK}' (${BUILD_SUBNET})..."
  docker network create \
    --driver bridge \
    --subnet "${BUILD_SUBNET}" \
    --opt "com.docker.network.bridge.name=kertex-build0" \
    "${BUILD_NETWORK}"
fi

apply_build_network_isolation() {
  if ! command -v iptables >/dev/null 2>&1; then
    warn "iptables is not available; skipping DOCKER-USER isolation rules for ${BUILD_SUBNET}."
    return 0
  fi

  local blocked_cidrs=("10.0.0.0/8" "172.16.0.0/12" "192.168.0.0/16" "169.254.169.254/32")
  local cidr
  for cidr in "${blocked_cidrs[@]}"; do
    if ${SUDO} iptables -C DOCKER-USER -s "${BUILD_SUBNET}" -d "${cidr}" -j DROP >/dev/null 2>&1; then
      log "iptables rule already present: DROP ${BUILD_SUBNET} -> ${cidr}"
    elif ${SUDO} iptables -I DOCKER-USER -s "${BUILD_SUBNET}" -d "${cidr}" -j DROP >/dev/null 2>&1; then
      log "Applied iptables rule: DROP ${BUILD_SUBNET} -> ${cidr}"
    else
      warn "Could not apply iptables rule for ${BUILD_SUBNET} -> ${cidr} (requires root/sudo and DOCKER-USER chain)."
      return 0
    fi
  done

  if command -v netfilter-persistent >/dev/null 2>&1; then
    log "Persisting iptables rules via netfilter-persistent..."
    ${SUDO} netfilter-persistent save >/dev/null 2>&1 || warn "Failed to save iptables rules via netfilter-persistent."
  else
    log "To persist rules across reboots (Ubuntu): sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save"
  fi
}

apply_build_network_isolation

log "Bootstrap complete. Next steps:"
cat <<EOF
  1. Ensure .env is filled out (chmod 600 .env).
  2. Build the runner image: docker build -t kertex-builder:latest infra/build-image
  3. Start production stack: docker compose --env-file .env -f infra/docker-compose.yml up -d --build
  4. Schedule daily backups & health checks via cron (see README.md).
EOF
