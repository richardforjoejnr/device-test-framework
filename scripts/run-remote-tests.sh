#!/bin/bash

# Script to sync tests to a remote device and run them via SSH in a Docker container
# Uses environment variables from .env file for configuration

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Load environment variables from .env
if [ -f .env ]; then
  echo -e "${BLUE}Loading configuration from .env...${NC}"
  export $(grep -v '^#' .env | xargs)
else
  echo -e "${RED}Error: .env file not found!${NC}"
  echo -e "${YELLOW}Please copy .env.example to .env and configure your settings.${NC}"
  exit 1
fi

# Validate required environment variables
if [ -z "$DEVICE_SSH_HOST" ]; then
  echo -e "${RED}Error: DEVICE_SSH_HOST not set in .env${NC}"
  exit 1
fi

if [ -z "$DEVICE_SSH_PASSWORD" ] || [ "$DEVICE_SSH_PASSWORD" = "your_password_here" ]; then
  echo -e "${RED}Error: DEVICE_SSH_PASSWORD not set in .env${NC}"
  echo -e "${YELLOW}Please set a valid password in your .env file${NC}"
  exit 1
fi

# Set defaults
DEVICE_SSH_USER=${DEVICE_SSH_USER:-device}
DEVICE_TEST_DIR=${DEVICE_TEST_DIR:-/home/device/device-tests}
TEST_COMMAND=${1:-"npm test"}
DOCKER_IMAGE=${DOCKER_IMAGE:-node:20-slim}

echo -e "${GREEN}=== Remote Test Execution (Docker) ===${NC}"
echo -e "${BLUE}Host:${NC} $DEVICE_SSH_HOST"
echo -e "${BLUE}User:${NC} $DEVICE_SSH_USER"
echo -e "${BLUE}Remote Dir:${NC} $DEVICE_TEST_DIR"
echo -e "${BLUE}Docker Image:${NC} $DOCKER_IMAGE"
echo -e "${BLUE}Test Command:${NC} $TEST_COMMAND"
echo ""

# Check if expect is installed
if ! command -v expect &> /dev/null; then
  echo -e "${RED}Error: 'expect' command not found${NC}"
  echo -e "${YELLOW}Please install expect: brew install expect${NC}"
  exit 1
fi

echo -e "${BLUE}Step 1: Building TypeScript locally...${NC}"
npm run build

echo -e "${BLUE}Step 2: Creating tarball of test code...${NC}"
tar czf /tmp/device-tests.tar.gz \
  --exclude node_modules \
  --exclude .git \
  --exclude coverage \
  --exclude test-results \
  --exclude .env \
  --exclude "*.log" \
  .

echo -e "${BLUE}Step 3: Syncing code to device...${NC}"
cat > /tmp/upload_remote.exp << EOF
#!/usr/bin/expect -f
set timeout 300

# Create remote directory
spawn ssh ${DEVICE_SSH_USER}@${DEVICE_SSH_HOST} "mkdir -p ${DEVICE_TEST_DIR}"
expect {
  "password:" {
    send "${DEVICE_SSH_PASSWORD}\r"
    exp_continue
  }
  eof
}

# Upload tarball
spawn scp /tmp/device-tests.tar.gz ${DEVICE_SSH_USER}@${DEVICE_SSH_HOST}:${DEVICE_TEST_DIR}/
expect {
  "password:" {
    send "${DEVICE_SSH_PASSWORD}\r"
    exp_continue
  }
  eof
}

# Extract tarball
spawn ssh ${DEVICE_SSH_USER}@${DEVICE_SSH_HOST} "cd ${DEVICE_TEST_DIR} && tar xzf device-tests.tar.gz && rm device-tests.tar.gz"
expect {
  "password:" {
    send "${DEVICE_SSH_PASSWORD}\r"
    exp_continue
  }
  eof
}
EOF
chmod +x /tmp/upload_remote.exp
/tmp/upload_remote.exp
rm /tmp/device-tests.tar.gz

echo -e "${BLUE}Step 4: Running tests in Docker container on device...${NC}"
# Export variables for expect script
export DEVICE_SSH_USER
export DEVICE_SSH_HOST
export DEVICE_SSH_PASSWORD
export DEVICE_TEST_DIR
export TEST_COMMAND
export DOCKER_IMAGE

# Export test environment variables (will be passed to Docker container)
export GITHUB_TOKEN=${GITHUB_TOKEN:-}
export EXPECTED_BUNDLE_VERSION=${EXPECTED_BUNDLE_VERSION:-}
export QASE_MODE=${QASE_MODE:-off}
export QASE_TESTOPS_API_TOKEN=${QASE_TESTOPS_API_TOKEN:-}
export QASE_TESTOPS_PROJECT=${QASE_TESTOPS_PROJECT:-}
export QASE_ENVIRONMENT=${QASE_ENVIRONMENT:-}
export WEB_UI_URL=${WEB_UI_URL:-}
export WEB_UI_USERNAME=${WEB_UI_USERNAME:-}
export WEB_UI_PASSWORD=${WEB_UI_PASSWORD:-}

cat > /tmp/run_docker_tests.exp << 'EOFEXP'
#!/usr/bin/expect -f
set timeout 1800

set ssh_user "$env(DEVICE_SSH_USER)"
set ssh_host "$env(DEVICE_SSH_HOST)"
set ssh_password "$env(DEVICE_SSH_PASSWORD)"
set test_dir "$env(DEVICE_TEST_DIR)"
set test_command "$env(TEST_COMMAND)"
set docker_image "$env(DOCKER_IMAGE)"

# Get environment variables to pass to Docker
set npm_github_token "$env(GITHUB_TOKEN)"
set expected_bundle_version "$env(EXPECTED_BUNDLE_VERSION)"
set qase_mode "$env(QASE_MODE)"
set qase_token "$env(QASE_TESTOPS_API_TOKEN)"
set qase_project "$env(QASE_TESTOPS_PROJECT)"
set qase_env "$env(QASE_ENVIRONMENT)"
set web_ui_url "$env(WEB_UI_URL)"
set web_ui_username "$env(WEB_UI_USERNAME)"
set web_ui_password "$env(WEB_UI_PASSWORD)"

# Create the Docker run command with environment variables
set docker_cmd "docker run --rm \
  --privileged \
  --pid=host \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /home/device:/home/device \
  -v /opt/device:/opt/device \
  -v ${test_dir}:/workspace \
  -w /workspace \
  -e CI=true \
  -e DOCKER_API_VERSION=1.43 \
  -e GITHUB_TOKEN=\"${npm_github_token}\" \
  -e EXPECTED_BUNDLE_VERSION=\"${expected_bundle_version}\" \
  -e QASE_MODE=\"${qase_mode}\" \
  -e QASE_TESTOPS_API_TOKEN=\"${qase_token}\" \
  -e QASE_TESTOPS_PROJECT=\"${qase_project}\" \
  -e QASE_ENVIRONMENT=\"${qase_env}\" \
  -e WEB_UI_URL=\"${web_ui_url}\" \
  -e WEB_UI_USERNAME=\"${web_ui_username}\" \
  -e WEB_UI_PASSWORD=\"${web_ui_password}\" \
  ${docker_image} \
  bash -c '\
    apt-get update -qq && \
    apt-get install -y -qq sqlite3 curl ca-certificates util-linux > /dev/null 2>&1 && \
    curl -fsSL https://get.docker.com -o get-docker.sh && \
    sh get-docker.sh > /dev/null 2>&1 && \
    echo \"Installing npm dependencies...\" && \
    npm install --silent && \
    echo \"Installing Playwright browsers...\" && \
    npx playwright install --with-deps chromium > /dev/null 2>&1 && \
    echo \"\" && \
    echo \"Running tests...\" && \
    echo \"\" && \
    ${test_command}'"

spawn ssh ${ssh_user}@${ssh_host} ${docker_cmd}
expect {
  "password:" {
    send "${ssh_password}\r"
    exp_continue
  }
  eof
}

# Capture exit code
catch wait result
set exit_code [lindex $result 3]
exit $exit_code
EOFEXP
chmod +x /tmp/run_docker_tests.exp
/tmp/run_docker_tests.exp
TEST_EXIT_CODE=$?

echo ""
if [ $TEST_EXIT_CODE -eq 0 ]; then
  echo -e "${GREEN}✓ Tests completed successfully!${NC}"
else
  echo -e "${RED}✗ Tests failed with exit code: $TEST_EXIT_CODE${NC}"
fi

echo ""
echo -e "${BLUE}Test results are available on the device:${NC}"
echo -e "${YELLOW}  ssh ${DEVICE_SSH_USER}@${DEVICE_SSH_HOST}${NC}"
echo -e "${YELLOW}  cd ${DEVICE_TEST_DIR}${NC}"
echo -e "${YELLOW}  cat test-results/junit.xml${NC}"

# Cleanup: delete the remote test directory
echo -e "${BLUE}Cleaning up remote test directory...${NC}"

cat > /tmp/cleanup_remote.exp << EOF
#!/usr/bin/expect -f
set timeout 120
spawn ssh -tt ${DEVICE_SSH_USER}@${DEVICE_SSH_HOST} "sudo rm -rf ${DEVICE_TEST_DIR}"
expect {
  "password:" {
    send "${DEVICE_SSH_PASSWORD}\r"
    exp_continue
  }
  "sudo" {
    send "${DEVICE_SSH_PASSWORD}\r"
    exp_continue
  }
  eof
}
EOF
chmod +x /tmp/cleanup_remote.exp
/tmp/cleanup_remote.exp

exit $TEST_EXIT_CODE
