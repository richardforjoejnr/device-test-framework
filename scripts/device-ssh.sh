#!/bin/bash
# Run a command on the device over SSH.
#
# Reads connection details from the repo .env file
# (DEVICE_IP or DEVICE_SSH_HOST, DEVICE_SSH_USER, DEVICE_SSH_PASSWORD).
#
# Target precedence: DEVICE_IP (LAN IP) wins; otherwise DEVICE_SSH_HOST
# (an ~/.ssh/config alias). DEVICE_IP is preferred because the my-device alias
# may point at an SSH tunnel rather than the device's LAN address.
#
# Auth precedence:
#   1. SSH key / agent forwarding (if DEVICE_SSH_PASSWORD is empty)
#   2. sshpass with the password from .env (if available on PATH)
#   3. Falls back to interactive password prompt
#
# Usage:
#   scripts/device-ssh.sh "<remote command>"
#   scripts/device-ssh.sh "docker ps"
#   scripts/device-ssh.sh "cat /opt/device/manifest.json"

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/../.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "Error: $ENV_FILE not found. Copy .env.example to .env and fill in DEVICE_SSH_* values." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

# Prefer the explicit LAN IP; fall back to the ssh-config host alias.
DEVICE_TARGET="${DEVICE_IP:-${DEVICE_SSH_HOST:-}}"
: "${DEVICE_TARGET:?Set DEVICE_IP or DEVICE_SSH_HOST in .env}"
DEVICE_SSH_USER="${DEVICE_SSH_USER:-device}"

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 \"<remote command>\"" >&2
  exit 2
fi

REMOTE_CMD="$*"
SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o LogLevel=ERROR)

if [ -z "${DEVICE_SSH_PASSWORD:-}" ]; then
  # Key-based auth
  ssh "${SSH_OPTS[@]}" "$DEVICE_SSH_USER@$DEVICE_TARGET" "$REMOTE_CMD"
elif command -v sshpass >/dev/null 2>&1; then
  sshpass -p "$DEVICE_SSH_PASSWORD" ssh "${SSH_OPTS[@]}" "$DEVICE_SSH_USER@$DEVICE_TARGET" "$REMOTE_CMD"
else
  echo "Warning: sshpass not installed and DEVICE_SSH_PASSWORD is set." >&2
  echo "Install sshpass (brew install sshpass) or configure SSH key auth to skip the password prompt." >&2
  ssh "${SSH_OPTS[@]}" "$DEVICE_SSH_USER@$DEVICE_TARGET" "$REMOTE_CMD"
fi
