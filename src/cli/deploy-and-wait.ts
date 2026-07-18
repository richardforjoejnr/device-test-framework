#!/usr/bin/env node
import { deployDeviceAndWait } from '../utils/deployment.utils.js';
import { resolveDeviceMacAddress } from '../utils/device-info.utils.js';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function main() {
  const verbose = hasFlag('--verbose') || hasFlag('-v');
  const autoDetect = hasFlag('--auto-detect');

  const log = verbose ? console.log : () => {};

  // Get or auto-detect device ID
  let deviceId = arg('--device-id') ?? process.env.DEVICE_ID;

  if (!deviceId && autoDetect) {
    log('🔍 Auto-detecting device MAC address...');
    deviceId = resolveDeviceMacAddress();
    log(`   Detected: ${deviceId}`);
  }

  const softwareVersion = arg('--software-version') ?? process.env.SOFTWARE_VERSION;
  const configId = arg('--config-id') ?? process.env.CONFIG_ID;

  if (!deviceId || !softwareVersion || !configId) {
    console.error('❌ Missing required arguments');
    console.error('');
    console.error('Usage:');
    console.error('  deploy-and-wait --device-id <MAC> --software-version <VERSION> --config-id <CONFIG>');
    console.error('');
    console.error('Options:');
    console.error('  --device-id <MAC>        Device MAC address (e.g., 00:11:22:33:44:55)');
    console.error('  --software-version <VERSION> Bundle version to deploy (e.g., 108.0.0)');
    console.error('  --config-id <CONFIG>         Config ID to use (e.g., config-dev_full-...)');
    console.error('  --auto-detect                Auto-detect device MAC from network interface');
    console.error('  --verbose, -v                Enable verbose logging');
    console.error('');
    console.error('Environment Variables:');
    console.error('  DEVICE_ID                Fallback for --device-id');
    console.error('  SOFTWARE_VERSION             Fallback for --software-version');
    console.error('  CONFIG_ID                    Fallback for --config-id');
    console.error('  PORTAL_USERNAME              Required: Cloud username');
    console.error('  PORTAL_PASSWORD              Required: Cloud password');
    console.error('  GITHUB_TOKEN                 Required: GitHub token for workflow polling');
    console.error('');
    process.exit(1);
  }

  log('🚀 Starting deployment...');
  log(`   Device: ${deviceId}`);
  log(`   Version: ${softwareVersion}`);
  log(`   Config: ${configId}`);

  const result = await deployDeviceAndWait({
    deviceId,
    softwareVersion,
    configId,
    githubToken: process.env.GITHUB_TOKEN,
    pollIntervalMs: Number(process.env.POLL_INTERVAL_MS || 5 * 60_000),
    timeoutMs: Number(process.env.TIMEOUT_MS || 50 * 60_000),
  });

  console.log('✅ Deployment completed successfully');
  console.log(`   Rollout ID: ${result.rolloutId}`);
  console.log(`   Outcome: ${result.outcome}`);
  if (result.githubRunUrl) {
    console.log(`   GitHub Run: ${result.githubRunUrl}`);
  }
}

main().catch((err) => {
  console.error('❌ Deployment failed');
  console.error(err.message || err);
  if (err.cause) {
    console.error('Caused by:', err.cause.message || err.cause);
  }
  process.exit(1);
});
