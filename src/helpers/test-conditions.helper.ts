import { DockerHelper } from './docker.helper';
import { ShellHelper } from './shell.helper';
import { readFileSync } from 'fs';
import { MANIFEST_PATH } from '../constants/device-paths.js';

/**
 * Test condition helper for conditional test execution
 */

interface ContainerCondition {
  exists: boolean;
  containerId?: string;
  reason?: string;
}

interface VersionCondition {
  matches: boolean;
  currentVersion?: string;
  reason?: string;
}

interface BundleManifest {
  version: string;
  semanticVersion: string;
  format: string;
  components: Record<string, any>;
  scripts: Record<string, string>;
  metadata: Record<string, any>;
}

const containerCache = new Map<string, ContainerCondition>();
let bundleVersionCache: string | null | undefined = undefined;

/**
 * Check if a container exists on the device
 */
export function checkContainer(containerNamePattern: string): ContainerCondition {
  if (containerCache.has(containerNamePattern)) {
    return containerCache.get(containerNamePattern)!;
  }

  try {
    const container = DockerHelper.findContainer(containerNamePattern);

    if (container) {
      const condition: ContainerCondition = {
        exists: true,
        containerId: container.id,
      };
      containerCache.set(containerNamePattern, condition);
      return condition;
    } else {
      const condition: ContainerCondition = {
        exists: false,
        reason: `Container '${containerNamePattern}' not found`,
      };
      containerCache.set(containerNamePattern, condition);
      return condition;
    }
  } catch (error) {
    const condition: ContainerCondition = {
      exists: false,
      reason: error instanceof Error ? error.message : String(error),
    };
    containerCache.set(containerNamePattern, condition);
    return condition;
  }
}

/**
 * Check if a container does NOT exist (for use with describe.skipIf)
 *
 * @example
 * describe.skipIf(requireContainer('user-equipment'))('User Equipment Tests', () => {
 *   it('should work', () => {
 *     // Only runs if container exists
 *   });
 * });
 */
export function requireContainer(containerNamePattern: string): boolean {
  const condition = checkContainer(containerNamePattern);

  if (!condition.exists) {
    console.log(`⚠️  Skipping tests - ${condition.reason}`);
    return true; // Skip the tests
  } else {
    console.log(`✓ Container '${containerNamePattern}' found (${condition.containerId})`);
    return false; // Don't skip
  }
}

/**
 * Clear the container cache (useful for testing)
 */
export function clearContainerCache() {
  containerCache.clear();
}

/**
 * Get the current bundle version from manifest.json
 * Results are cached per test run
 */
export function getBundleVersion(): string | null {
  if (bundleVersionCache !== undefined) {
    return bundleVersionCache;
  }

  try {
    const manifestContent = ShellHelper.execOnHost(`cat ${MANIFEST_PATH}`, '')

    const manifest: BundleManifest = JSON.parse(manifestContent);
    bundleVersionCache = manifest.version;
    return bundleVersionCache;
  } catch (error) {
    console.warn(`Failed to read bundle version: ${error instanceof Error ? error.message : String(error)}`);
    bundleVersionCache = null;
    return null;
  }
}

/**
 * Compare semantic versions (supports X.Y.Z format)
 */
function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);

  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const part1 = parts1[i] || 0;
    const part2 = parts2[i] || 0;

    if (part1 > part2) return 1;
    if (part1 < part2) return -1;
  }

  return 0;
}

/**
 * Check if current bundle version matches the condition
 *
 * @param minVersion - Minimum version (inclusive)
 * @param maxVersion - Maximum version (inclusive)
 *
 * @example
 * checkVersion('108.0.0') // >= 108.0.0
 * checkVersion('108.0.0', '110.0.0') // >= 108.0.0 and <= 110.0.0
 * checkVersion(undefined, '107.0.0') // <= 107.0.0
 */
export function checkVersion(minVersion?: string, maxVersion?: string): VersionCondition {
  const currentVersion = getBundleVersion();

  if (!currentVersion) {
    return {
      matches: false,
      reason: 'Bundle version could not be determined',
    };
  }

  // Check minimum version
  if (minVersion) {
    const comparison = compareVersions(currentVersion, minVersion);
    if (comparison < 0) {
      return {
        matches: false,
        currentVersion,
        reason: `Current version ${currentVersion} is below minimum ${minVersion}`,
      };
    }
  }

  // Check maximum version
  if (maxVersion) {
    const comparison = compareVersions(currentVersion, maxVersion);
    if (comparison > 0) {
      return {
        matches: false,
        currentVersion,
        reason: `Current version ${currentVersion} is above maximum ${maxVersion}`,
      };
    }
  }

  return {
    matches: true,
    currentVersion,
  };
}

/**
 * Check if version does NOT match (for use with describe.skipIf)
 *
 * @param minVersion - Minimum version (inclusive), undefined for no minimum
 * @param maxVersion - Maximum version (inclusive), undefined for no maximum
 *
 * @example
 * // Only run on 108.0.0 and above
 * describe.skipIf(requireVersion('108.0.0'))('New Features', () => {
 *   it('should work', () => {
 *     // Only runs on 108.0.0+
 *   });
 * });
 *
 * @example
 * // Only run on 107.x.x and below
 * describe.skipIf(requireVersion(undefined, '107.999.999'))('Legacy Features', () => {
 *   it('should work', () => {
 *     // Only runs on <= 107.x.x
 *   });
 * });
 *
 * @example
 * // Only run on versions between 108.0.0 and 110.0.0
 * describe.skipIf(requireVersion('108.0.0', '110.0.0'))('Version Range', () => {
 *   it('should work', () => {
 *     // Only runs on 108.0.0 - 110.0.0
 *   });
 * });
 */
export function requireVersion(minVersion?: string, maxVersion?: string): boolean {
  const condition = checkVersion(minVersion, maxVersion);

  if (!condition.matches) {
    console.log(`⚠️  Skipping tests - ${condition.reason}`);
    return true; // Skip the tests
  } else {
    const versionRange = minVersion && maxVersion
      ? `${minVersion} - ${maxVersion}`
      : minVersion
      ? `>= ${minVersion}`
      : maxVersion
      ? `<= ${maxVersion}`
      : 'any';
    console.log(`✓ Version check passed: ${condition.currentVersion} (required: ${versionRange})`);
    return false; // Don't skip
  }
}

/**
 * Clear the version cache (useful for testing)
 */
export function clearVersionCache() {
  bundleVersionCache = undefined;
  componentVersionsCache = undefined;
}

// ---------------------------------------------------------------------------
// Per-component / multi-constraint version checks
// ---------------------------------------------------------------------------

import semver from 'semver';

/**
 * Map of constraint key (camelCase, used by tests) → image name (kebab-case, as it
 * appears in `docker ps`). Only components listed here can be referenced by tests
 * via `matchesVersion({...})`. Add new ones as needed.
 */
const KNOWN_COMPONENTS = {
  localApi: 'local-api',
  mqttBroker: 'mqtt-broker',
  deviceManager: 'device-manager',
  certificateManager: 'certificate-manager',
} as const;

type ComponentKey = keyof typeof KNOWN_COMPONENTS;

export interface VersionConstraints {
  /** Bundle version range, e.g. ">=26.01.0.0" or ">=26.01.0.0 <26.02.0.0" (4-part numeric) */
  bundle?: string;
  /** Local API semver range, e.g. ">=1.6.0", "^2.0.0", "<2.0.0" */
  localApi?: string;
  /** MQTT broker semver range, e.g. ">=2.4.0" */
  mqttBroker?: string;
  /** Device manager semver range */
  deviceManager?: string;
  /** Certificate manager semver range */
  certificateManager?: string;
}

let componentVersionsCache: Map<string, string> | undefined = undefined;

/**
 * Read versions for every running container from `docker ps` image tags.
 * `myorg/mqtt-broker:v2.4.0` → `{ 'mqtt-broker' => '2.4.0' }`.
 * Cached per test run; clear with `clearVersionCache()`.
 */
function loadComponentVersions(): Map<string, string> {
  if (componentVersionsCache) return componentVersionsCache;

  const map = new Map<string, string>();
  try {
    const containers = DockerHelper.getContainers();
    for (const c of containers) {
      // image like "myorg/mqtt-broker:v2.4.0" or "mqtt-broker:v2.4.0"
      const lastSlash = c.image.lastIndexOf('/');
      const nameAndTag = lastSlash >= 0 ? c.image.slice(lastSlash + 1) : c.image;
      const colon = nameAndTag.indexOf(':');
      if (colon < 0) continue;
      const name = nameAndTag.slice(0, colon).toLowerCase();
      const rawTag = nameAndTag.slice(colon + 1).replace(/^v/i, '');
      // Coerce 2-part versions ("1.1" → "1.1.0") so semver accepts them.
      const coerced = semver.coerce(rawTag);
      if (!coerced) continue;
      map.set(name, coerced.version);
    }
  } catch (error) {
    console.warn(`Failed to read component versions: ${error instanceof Error ? error.message : String(error)}`);
  }

  componentVersionsCache = map;
  return map;
}

/**
 * Get the running version of a single component (kebab-case image name).
 * Returns `null` if the container isn't running or has no version tag.
 *
 * @example
 * getComponentVersion('local-api') // '1.6.0' | null
 */
export function getComponentVersion(componentImageName: string): string | null {
  return loadComponentVersions().get(componentImageName.toLowerCase()) ?? null;
}

/**
 * Check whether a 4-part bundle version satisfies a range expression.
 * Supports `>=`, `<=`, `>`, `<`, `=` joined by whitespace, e.g. `">=26.01.0.0 <26.02.0.0"`.
 */
function bundleSatisfies(version: string, range: string): boolean {
  const clauses = range.trim().split(/\s+/);
  for (const clause of clauses) {
    const m = clause.match(/^(>=|<=|>|<|=)(.+)$/);
    if (!m) {
      console.warn(`Invalid bundle constraint clause: "${clause}" (expected operator like >=, <=, >, <, =)`);
      return false;
    }
    const [, op, target] = m;
    const cmp = compareVersions(version, target);
    switch (op) {
      case '>=': if (cmp < 0) return false; break;
      case '<=': if (cmp > 0) return false; break;
      case '>':  if (cmp <= 0) return false; break;
      case '<':  if (cmp >= 0) return false; break;
      case '=':  if (cmp !== 0) return false; break;
    }
  }
  return true;
}

/**
 * Whether the device satisfies ALL the given version constraints. Pass the
 * result to vitest's `it.runIf` / `it.skipIf` / `describe.runIf` so tests are
 * properly skipped (rather than running and asserting a skip mid-body).
 *
 * Component versions come from running container image tags (`docker ps`); the
 * bundle version comes from the device's local `manifest.json`.
 *
 * A constraint on a component that isn't running returns `false` — tests guarded
 * by `matchesVersion({ localApi: ... })` won't run on a device with no
 * local-api container.
 *
 * @example
 * // Only run on local-api 1.x
 * describe.runIf(matchesVersion({ localApi: '>=1.0.0 <2.0.0' }))('Local API v1 tests', () => {
 *   it('should support v1 endpoint', () => { ... });
 * });
 *
 * @example
 * // Skip on older bundles
 * it.skipIf(!matchesVersion({ bundle: '>=26.01.0.0' }))('cert rotation', () => { ... });
 *
 * @example
 * // Combined: local-api v2+ AND mqtt-broker v2.4+
 * it.runIf(matchesVersion({ localApi: '>=2.0.0', mqttBroker: '>=2.4.0' }))(
 *   'TLS rotation flow', () => { ... }
 * );
 */
export function matchesVersion(constraints: VersionConstraints): boolean {
  if (constraints.bundle) {
    const bundle = getBundleVersion();
    if (!bundle) return false;
    if (!bundleSatisfies(bundle, constraints.bundle)) return false;
  }

  for (const key of Object.keys(KNOWN_COMPONENTS) as ComponentKey[]) {
    const range = constraints[key];
    if (!range) continue;
    const installed = getComponentVersion(KNOWN_COMPONENTS[key]);
    if (!installed) return false;
    if (!semver.satisfies(installed, range)) return false;
  }

  return true;
}

/**
 * In-test guard. Skips the current test (with a clear log message) if the
 * constraints aren't satisfied. Use this when the constraint is computed
 * dynamically inside the test body. For static constraints, prefer
 * `it.runIf(matchesVersion({...}))` — vitest reports those as "skipped"
 * properly.
 *
 * @example
 * it('does the v2 thing', (ctx) => {
 *   requireMatchingVersion({ localApi: '>=2.0.0' }, ctx);
 *   // ...rest of test body
 * });
 */
export function requireMatchingVersion(constraints: VersionConstraints, testContext?: { skip: () => void }): void {
  if (matchesVersion(constraints)) return;

  const summary = describeUnmatchedConstraints(constraints);
  console.log(`⚠️  Skipping test — version constraint not satisfied: ${summary}`);
  if (testContext?.skip) {
    testContext.skip();
  } else {
    // No vitest context provided — throw a marker error the test runner can interpret.
    // Callers should prefer passing the test context for cleaner skip behaviour.
    throw new Error(`SKIP: version constraint not satisfied (${summary})`);
  }
}

function describeUnmatchedConstraints(constraints: VersionConstraints): string {
  const parts: string[] = [];
  if (constraints.bundle) {
    parts.push(`bundle ${constraints.bundle} (have ${getBundleVersion() ?? 'unknown'})`);
  }
  for (const key of Object.keys(KNOWN_COMPONENTS) as ComponentKey[]) {
    const range = constraints[key];
    if (!range) continue;
    const installed = getComponentVersion(KNOWN_COMPONENTS[key]) ?? 'not installed';
    parts.push(`${key} ${range} (have ${installed})`);
  }
  return parts.join(', ');
}
