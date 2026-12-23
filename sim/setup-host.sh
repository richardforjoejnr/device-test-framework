#!/usr/bin/env bash
# Makes a Linux machine (a GitHub-hosted runner VM) look like the device: the device user, the app directories the
# tests expect, a version manifest, and the web UI's login. Then starts the simulated container stack.
# Needs sudo. Credentials come from WEB_UI_USERNAME / WEB_UI_PASSWORD.
set -euo pipefail
cd "$(dirname "$0")"

: "${WEB_UI_USERNAME:?set WEB_UI_USERNAME}"
: "${WEB_UI_PASSWORD:?set WEB_UI_PASSWORD}"

id device >/dev/null 2>&1 || sudo useradd --create-home --shell /bin/bash device
sudo mkdir -p /home/device/device-apps/logs /opt/device
echo '{"version":"1.4.0.0","model":"SIM-1000"}' | sudo tee /opt/device/manifest.json >/dev/null
sudo chown -R device:device /home/device

printf '%s:%s\n' "$WEB_UI_USERNAME" "$(openssl passwd -apr1 "$WEB_UI_PASSWORD")" > web-ui/.htpasswd

docker compose up --detach --build --wait --wait-timeout 120
docker compose ps
