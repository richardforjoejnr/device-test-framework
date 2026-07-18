import { describe, it, expect, beforeAll } from 'vitest';
import { ShellHelper, DockerHelper } from '../helpers';
import { fetchBundleManifests, BundleManifests } from '../utils';
import {
  DeviceManifest,
  ContainerVersion,
  getBundleVersion,
  extractDeviceAppsVersionFromManifests,
  extractArtifactsFromManifests,
  filterRelevantArtifacts,
  verifyArtifacts,
  formatVerificationResults,
  extractImageNames,
  checkExpectedContainers,
} from '../utils/bundle-verification.util';
import { DEVICE_APPS_DIR, MANIFEST_PATH } from '../constants';

/**
 * Smoke tests - Quick sanity checks to verify test environment
 */
describe('Smoke Tests', () => {
  let bundleVersion: string; // e.g., 26.01.1.0 (deployment bundle version)
  let deviceAppsVersion: string; // e.g., 109.0.0 (device apps version from manifest)
  let deviceManifest: DeviceManifest;
  let bundleManifests: BundleManifests; // Fetched once and reused across tests

  beforeAll(async () => {
    bundleVersion = process.env.EXPECTED_BUNDLE_VERSION || '26.01.1.0';
    bundleManifests = await fetchBundleManifests(bundleVersion);
  });
  it('should be running on a device', () => {
    // Check if we can execute basic commands
    const hostname = ShellHelper.execOnHost('hostname');

    expect(hostname).toBeTruthy();
    console.log(`Running on: ${hostname}`);

        const hasDeviceApps = ShellHelper.dirExists(DEVICE_APPS_DIR);

    expect(hasDeviceApps).toBe(true);
    console.log('Device directory structure present');
  });


  it('should be able to list Docker containers', () => {
    const containers = DockerHelper.getContainers();

    expect(Array.isArray(containers)).toBe(true);
    console.log(`Found ${containers.length} running container(s)`);
  });

  it('should read device manifest and verify version', () => {
    console.log(`Bundle version: ${bundleVersion}`);

    // Read device's local manifest file
    const exists = ShellHelper.fileExists(MANIFEST_PATH);
    if (!exists) {
      throw new Error(`Device manifest not found at ${MANIFEST_PATH}`);
    }

    deviceManifest = ShellHelper.readJson<DeviceManifest>(MANIFEST_PATH);
    expect(deviceManifest).toBeDefined();

    // Extract device apps version from local manifest
    const actualDeviceAppsVersion = getBundleVersion(deviceManifest) || '';
    console.log(`Device apps version (from local manifest): ${actualDeviceAppsVersion}`);

    expect(bundleManifests.core).toBeDefined();

    // Debug: Show what artifacts are in the bundle
    console.log(`Bundle manifest artifacts for ${bundleVersion}:`);
    if (bundleManifests.core) {
      for (const [os, artifacts] of Object.entries(bundleManifests.core)) {
        console.log(`  ${os}: ${artifacts?.length || 0} artifacts`);
        const deviceAppsArtifacts = artifacts?.filter(a =>
          a.meta?.artifact?.includes('device-apps')
        );
        if (deviceAppsArtifacts && deviceAppsArtifacts.length > 0) {
          console.log(`    Device apps artifacts:`, deviceAppsArtifacts.map(a => a.meta?.artifact).join(', '));
        }
      }
    }

    // Extract expected device apps version from bundle manifest artifacts
    deviceAppsVersion = extractDeviceAppsVersionFromManifests(bundleManifests) || '';

    if (!deviceAppsVersion) {
      // Fallback to environment variable if extraction fails
      deviceAppsVersion = process.env.EXPECTED_DEVICE_APPS_VERSION || '109.0.0';
      console.log(`⚠️ Could not extract device apps version from bundle manifest, using fallback: ${deviceAppsVersion}`);
      console.log(`   This may cause 404 errors if the fallback version doesn't exist in the repository`);
    } else {
      console.log(`✓ Expected device apps version (from bundle manifest): ${deviceAppsVersion}`);
    }

    // Verify the local device apps version matches what's in the bundle
    expect(actualDeviceAppsVersion).toBe(deviceAppsVersion);
  });

  it('should verify running containers match bundle manifest', () => {
    if (!bundleVersion) {
      console.warn('No bundle version found, skipping');
      return;
    }

    // Get running containers from Docker
    const containers = DockerHelper.getContainers();
    const runningContainers: ContainerVersion[] = containers.map(c => ({
      name: c.name,
      image: c.image,
      version: c.image.split(':')[1] || undefined,
    }));

    console.log(`Running containers: ${runningContainers.length}`);

    // Extract and filter artifacts from the repository manifest (already fetched in beforeAll)
    const repoArtifacts = extractArtifactsFromManifests(bundleManifests);
    const relevantArtifacts = filterRelevantArtifacts(repoArtifacts);
    console.log(`Relevant artifacts: ${relevantArtifacts.length} (filtered from ${repoArtifacts.length})`);

    // Verify artifacts against running containers (compares manifest version vs image tag)
    const result = verifyArtifacts(relevantArtifacts, runningContainers);

    // Report results
    console.log(formatVerificationResults(result));

    // Test should pass if we have at least some verified containers
    expect(result.verified.length).toBeGreaterThan(0);

    // Fail if there are version mismatches
    if (result.mismatches.length > 0) {
      throw new Error(
        `Bundle verification failed: ${result.mismatches.length} version mismatch(es) found`
      );
    }
  });

  it('should verify expected containers are present', () => {
    if (!deviceAppsVersion) {
      console.warn('No device apps version found, skipping');
      return;
    }

    const expectedContainers = ['mqtt-broker', 'local-api'];
    const containers = DockerHelper.getContainers();

    // Extract image names and check for expected containers
    const imageNames = extractImageNames(containers);
    const { present, missing } = checkExpectedContainers(expectedContainers, imageNames);

    console.log(`Expected containers - Present: ${present.join(', ') || 'none'}`);
    if (missing.length > 0) {
      console.warn(`Expected containers - Missing: ${missing.join(', ')}`);
    }

    // At least the core containers should be present
    expect(present).toContain('mqtt-broker');
    expect(present).toContain('local-api');
  });
});
