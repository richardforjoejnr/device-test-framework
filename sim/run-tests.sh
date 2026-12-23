#!/usr/bin/env bash
# Runs the on-device suite the way the device workflow does, against the simulated device on this machine:
# in a privileged container with the Docker socket, the host's PID namespace (for nsenter) and the device's
# directories mounted. Uses the Playwright image, which already has Node and the browsers.
# Usage: sim/run-tests.sh [npm script, default "test"]
set -euo pipefail
cd "$(dirname "$0")/.."

SCRIPT="${1:-test}"
IMAGE="mcr.microsoft.com/playwright:v$(node -p "require('@playwright/test/package.json').version")-noble"

docker run --rm \
  --privileged --pid=host --network=host \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$(command -v docker)":/usr/local/bin/docker:ro \
  -v /home/device:/home/device \
  -v /opt/device:/opt/device \
  -v "$PWD":/work -w /work \
  -e CI -e WEB_UI_URL -e WEB_UI_USERNAME -e WEB_UI_PASSWORD \
  -e DISRUPTIVE_TESTS -e RESTART_TEST_CONTAINER -e DEVICE_VERSION_FILE -e DEVICE_RELEASE_VERSION -e IGNORED_FAILED_UNITS \
  -e WEB_UI_SCREENSHOT_FORMAT -e WEB_UI_VIDEO \
  "$IMAGE" \
  bash -c "npm ci --no-audit --no-fund && npm run $SCRIPT"
