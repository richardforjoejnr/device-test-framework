/**
 * Bundle verification utilities
 *
 * Helper functions for comparing deployed bundle artifacts with repository manifests
 */

import { BundleManifests } from './github-api.util';

export interface DeviceManifest {
  version?: string;
  semanticVersion?: string;
  artifacts?: Array<{
    artifact: string;
    [key: string]: any;
  }>;
}

export interface ContainerVersion {
  name: string;
  image: string;
  version?: string;
}

export interface VersionMap {
  containerName: string;
  version: string;
}

export interface VerificationResult {
  verified: string[];
  mismatches: string[];
  notFound: string[];
}

// Matches versions like "v2.3.2", "1.9.0", "v1.1" (patch optional). Used for both
// extracting versions and stripping them off artifact names.
const ARTIFACT_VERSION_REGEX = /[-_]v?(\d+\.\d+(?:\.\d+)?)/;
const ARTIFACT_VERSION_STRIP_REGEX = /[-_]v?\d+\.\d+(?:\.\d+)?.*$/;

/**
 * Extract version from artifact name
 *
 * @param artifact - Artifact name (e.g., "mqtt-broker_v2.3.2", "local-api_v1.4.1")
 * @returns Version string or null if not found
 *
 * @example
 * extractVersionFromArtifact("mqtt-broker_v2.3.2") // "2.3.2"
 * extractVersionFromArtifact("device-manager-v1.9.0") // "1.9.0"
 * extractVersionFromArtifact("docker-compose-update-module-v1.1") // "1.1"
 */
export function extractVersionFromArtifact(artifact: string): string | null {
  const match = artifact.match(ARTIFACT_VERSION_REGEX);
  return match ? match[1] : null;
}

/**
 * Extract container name from artifact
 *
 * @param artifact - Artifact name
 * @returns Container name without version
 *
 * @example
 * extractContainerName("mqtt-broker_v2.3.2") // "mqtt-broker"
 * extractContainerName("device-manager-v1.9.0") // "device-manager"
 */
export function extractContainerName(artifact: string): string {
  return artifact.replace(ARTIFACT_VERSION_STRIP_REGEX, '');
}

/**
 * Check if artifact should be ignored in verification
 *
 * @param artifact - Artifact name to check
 * @returns true if artifact should be ignored
 */
export function shouldIgnoreArtifact(artifact: string): boolean {
  const ignorePatterns = [
    'download-device-apps',
    'install-device-apps',
    '${args.config.id}',
    'configure_via_ota',
    'restart_device',
  ];

  return ignorePatterns.some(pattern => artifact.includes(pattern));
}

/**
 * Filter artifacts to only include relevant ones for verification
 *
 * @param artifacts - Array of artifacts from device manifest
 * @returns Filtered array of relevant artifacts
 */
export function filterRelevantArtifacts(
  artifacts: Array<{ artifact: string; [key: string]: any }>
): Array<{ artifact: string; [key: string]: any }> {
  return artifacts.filter(a => !shouldIgnoreArtifact(a.artifact));
}

/**
 * Extract artifacts list from repository manifests
 *
 * @param repoManifests - Repository manifests (core and optional)
 * @returns Array of artifacts with their names
 *
 * @example
 * const manifests = await fetchBundleManifests('108.0.0');
 * const artifacts = extractArtifactsFromManifests(manifests);
 * // Returns: [{ artifact: 'mqtt-broker_v2.3.2' }, { artifact: 'local-api_v1.4.1' }, ...]
 */
export function extractArtifactsFromManifests(
  repoManifests: BundleManifests
): Array<{ artifact: string }> {
  const artifacts: Array<{ artifact: string }> = [];

  // Extract from core manifest only
  if (repoManifests.core) {
    for (const [, artifactList] of Object.entries(repoManifests.core)) {
      if (!artifactList) continue;

      for (const artifact of artifactList) {
        if (artifact.meta?.artifact) {
          artifacts.push({ artifact: artifact.meta.artifact });
        }
      }
    }
  }

  return artifacts;
}

/**
 * Normalise a Docker image reference to just the image name.
 * e.g. "myorg/mqtt-broker:v2.4.0" → "mqtt-broker"
 */
function normaliseImageName(image: string): string {
  const parts = image.toLowerCase().split('/');
  return parts[parts.length - 1].split(':')[0];
}

/**
 * Decide whether a running container corresponds to a manifest artifact's container name.
 * Matches the image name (preferred) or container name, allowing an optional docker-compose
 * suffix (e.g. `-1`, `_2`). Avoids false positives from unrelated names that happen to
 * contain the artifact name as a substring.
 */
function isContainerForArtifact(container: ContainerVersion, artifactContainerName: string): boolean {
  const target = artifactContainerName.toLowerCase();
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matcher = new RegExp(`^${escaped}([-_]\\d+)?$`);
  return matcher.test(normaliseImageName(container.image)) || matcher.test(container.name.toLowerCase());
}

/**
 * Verify each artifact in the repository manifest is satisfied by a running container of the
 * matching version. Compares the manifest version against the actual image tag on the running
 * container (e.g. `myorg/mqtt-broker:v2.4.0` → `2.4.0`).
 *
 * @param artifacts - Artifacts expected by the repository manifest
 * @param runningContainers - Currently running containers
 * @returns Verification results with verified, mismatches, and not found
 */
export function verifyArtifacts(
  artifacts: Array<{ artifact: string; [key: string]: any }>,
  runningContainers: ContainerVersion[],
): VerificationResult {
  const verified: string[] = [];
  const mismatches: string[] = [];
  const notFound: string[] = [];

  for (const artifact of artifacts) {
    const containerName = extractContainerName(artifact.artifact);
    const expectedVersion = extractVersionFromArtifact(artifact.artifact);

    if (!expectedVersion) {
      console.warn(`  Could not extract version from: ${artifact.artifact}`);
      continue;
    }

    // Match strictly on the image name (after stripping registry/tag) or the container name,
    // allowing only a `-N` / `_N` docker-compose suffix. This prevents an artifact like
    // "local-api" from matching an unrelated container such as "local-api-watcher".
    const runningContainer = runningContainers.find(c => isContainerForArtifact(c, containerName));

    if (!runningContainer) {
      notFound.push(`${containerName}: expected v${expectedVersion} but container not running`);
      continue;
    }

    // Compare manifest version against the running container's actual image tag.
    const runningVersion = (runningContainer.version || '').replace(/^v/i, '');

    if (!runningVersion) {
      mismatches.push(
        `${containerName}: expected v${expectedVersion} but running container ${runningContainer.image} has no version tag`,
      );
      continue;
    }

    if (runningVersion === expectedVersion) {
      verified.push(`${containerName}: v${expectedVersion} (running ${runningContainer.image})`);
    } else {
      mismatches.push(
        `${containerName}: manifest expects v${expectedVersion}, running container is v${runningVersion} (${runningContainer.image})`,
      );
    }
  }

  return { verified, mismatches, notFound };
}

/**
 * Get bundle version from device manifest
 *
 * @param manifest - Device manifest object
 * @returns Bundle version string or undefined
 */
export function getBundleVersion(manifest: DeviceManifest): string | undefined {
  return manifest.semanticVersion || manifest.version;
}

/**
 * Extract device apps version from bundle manifests
 * Looks for artifacts like "download-device-apps-109.0.0-v2.0.0" or "install-device-apps-109.0.0-v2.0.0"
 *
 * @param manifests - Repository manifests (core and optional)
 * @returns Device apps version string or undefined
 *
 * @example
 * const manifests = await fetchBundleManifests('26.01.1.0');
 * const version = extractDeviceAppsVersionFromManifests(manifests);
 * // Returns: "109.0.0"
 */
export function extractDeviceAppsVersionFromManifests(
  manifests: BundleManifests
): string | undefined {
  if (!manifests.core) return undefined;

  // Look through all OS versions (bookworm, buster, jessie)
  for (const [, artifacts] of Object.entries(manifests.core)) {
    if (!artifacts) continue;

    for (const artifact of artifacts) {
      const artifactName = artifact.meta?.artifact;
      if (!artifactName) continue;

      // Match patterns like "download-device-apps-109.0.0-v2.0.0" or "install-device-apps-109.0.0-v2.0.0"
      const match = artifactName.match(/(?:download|install)-device-apps-(\d+\.\d+\.\d+)/);
      if (match) {
        return match[1]; // Return the version (e.g., "109.0.0")
      }
    }
  }

  return undefined;
}

/**
 * Format verification results for console output
 *
 * @param result - Verification result
 * @returns Formatted string for console
 */
export function formatVerificationResults(result: VerificationResult): string {
  const lines: string[] = ['\nVerification Results:'];

  if (result.verified.length > 0) {
    lines.push(`\nVerified (${result.verified.length}):`);
    result.verified.forEach(msg => lines.push(`  ✓ ${msg}`));
  }

  if (result.notFound.length > 0) {
    lines.push(`\nNot Running (${result.notFound.length}):`);
    result.notFound.forEach(msg => lines.push(`  - ${msg}`));
  }

  if (result.mismatches.length > 0) {
    lines.push(`\nVersion Mismatches (${result.mismatches.length}):`);
    result.mismatches.forEach(msg => lines.push(`  ✗ ${msg}`));
  }

  return lines.join('\n');
}

/**
 * Extract image names from container list
 *
 * @param containers - Array of container objects with image property
 * @returns Array of image names (without tags)
 *
 * @example
 * const containers = [{ image: 'myorg/mqtt-broker:v2.4.0' }];
 * const names = extractImageNames(containers);
 * // Returns: ['mqtt-broker']
 */
export function extractImageNames(
  containers: Array<{ image: string }>
): string[] {
  return containers.map(c => {
    const imageParts = c.image.split('/');
    const imageNameWithTag = imageParts[imageParts.length - 1];
    return imageNameWithTag.split(':')[0].toLowerCase();
  });
}

/**
 * Check if expected containers are present in running containers
 *
 * @param expectedContainers - Array of expected container names
 * @param runningContainerNames - Array of running container names
 * @returns Object with present and missing arrays
 */
export function checkExpectedContainers(
  expectedContainers: string[],
  runningContainerNames: string[]
): { present: string[]; missing: string[] } {
  const present: string[] = [];
  const missing: string[] = [];

  for (const expected of expectedContainers) {
    const found = runningContainerNames.some(name =>
      name.toLowerCase().includes(expected.toLowerCase())
    );

    if (found) {
      present.push(expected);
    } else {
      missing.push(expected);
    }
  }

  return { present, missing };
}
