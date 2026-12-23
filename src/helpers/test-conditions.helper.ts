import semver from 'semver';
import { DockerHelper } from './docker.helper';
import { ShellHelper } from './shell.helper';

/**
 * Test condition helpers for conditional test execution
 *
 * Devices in a lab fleet run different sets of containers. These helpers let
 * tests declare what they need and skip cleanly when the device doesn't
 * satisfy it:
 *
 *   describe.skipIf(requireContainer('mongo'))('Mongo tests', ...)
 */

interface ContainerCondition {
  exists: boolean;
  containerId?: string;
  reason?: string;
}

const containerCache = new Map<string, ContainerCondition>();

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
 * describe.skipIf(requireContainer('mongo'))('Mongo Tests', () => {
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

// ---------------------------------------------------------------------------
// Version-gated tests
//
// Devices in a fleet rarely run the same versions. These helpers read the
// version of every running container from its image tag (`docker ps`), and an
// optional device release version, so tests can declare which versions they
// apply to and be reported as skipped elsewhere:
//
//   describe.runIf(matchesVersion({ images: { 'my-api': '>=2.0.0' } }))('API v2', ...)
//   it.skipIf(!matchesVersion({ release: '>=26.01.0.0' }))('new feature', ...)
// ---------------------------------------------------------------------------

/** Env var that pins the device's release version (e.g. set by the pipeline that deployed it) */
export const DEVICE_RELEASE_VERSION_ENV = 'DEVICE_RELEASE_VERSION';
/** Env var naming a JSON file on the device with a `version` field, read when the release isn't pinned */
export const DEVICE_VERSION_FILE_ENV = 'DEVICE_VERSION_FILE';

/** What a test needs: semver ranges per container image and/or a range on the device release version */
export interface VersionConstraints {
  /**
   * Semver range per container image name (the last path segment, without the tag), e.g.
   * `{ 'my-api': '>=1.6.0 <2.0.0', 'nginx': '^1.25.0' }`. A constraint on an image that isn't running doesn't match.
   */
  images?: Record<string, string>;
  /**
   * Range on the device release version, which may have any number of numeric parts (e.g. `26.05.1.0`).
   * Clauses joined by whitespace, each one of >=, <=, >, <, =: e.g. `">=26.01.0.0 <26.02.0.0"`.
   * When the release version isn't known, the constraint doesn't match.
   */
  release?: string;
}

let componentVersionsCache: Map<string, string> | undefined;
let releaseVersionCache: string | null | undefined;

/**
 * The version in a container image reference, or null when its tag isn't a version.
 * `registry.example.com/team/my-api:v2.4.0@sha256:…` -> `{ name: 'my-api', version: '2.4.0' }`.
 * Two-part versions are coerced (`1.1` -> `1.1.0`); build tags such as `pr-175_5f345ce` or `latest` give null.
 */
export function parseImageVersion(image: string): { name: string; version: string } | null {
  const ref = image.split('@')[0];
  const nameAndTag = ref.slice(ref.lastIndexOf('/') + 1);
  const colon = nameAndTag.indexOf(':');
  if (colon < 0) return null;
  const name = nameAndTag.slice(0, colon).toLowerCase();
  const rawTag = nameAndTag.slice(colon + 1).replace(/^v/i, '');
  // Only tags that are versions: coerce would turn a build tag like pr-175_5f345ce into 175.0.0
  if (!/^\d+\.\d+(\.\d+)?([-+.].*)?$/.test(rawTag)) return null;
  const coerced = semver.coerce(rawTag);
  return coerced ? { name, version: coerced.version } : null;
}

function loadComponentVersions(): Map<string, string> {
  if (componentVersionsCache) return componentVersionsCache;
  const map = new Map<string, string>();
  try {
    for (const c of DockerHelper.getContainers()) {
      const parsed = parseImageVersion(c.image);
      if (parsed) map.set(parsed.name, parsed.version);
    }
  } catch (error) {
    console.warn(`Failed to read component versions: ${error instanceof Error ? error.message : String(error)}`);
  }
  componentVersionsCache = map;
  return map;
}

/**
 * The running version of one container image (name without registry or tag), or null when it isn't running or
 * its tag isn't a version. Cached per test run; clear with `clearVersionCache()`.
 *
 * @example
 * getComponentVersion('my-api') // '1.6.0' | null
 */
export function getComponentVersion(imageName: string): string | null {
  return loadComponentVersions().get(imageName.toLowerCase()) ?? null;
}

/**
 * The device release version: `DEVICE_RELEASE_VERSION` when set, otherwise the `version` field of the JSON file
 * named by `DEVICE_VERSION_FILE` (read on the host). Null when neither gives one. Cached per test run.
 */
export function getReleaseVersion(): string | null {
  if (releaseVersionCache !== undefined) return releaseVersionCache;
  releaseVersionCache = process.env[DEVICE_RELEASE_VERSION_ENV]?.trim() || null;
  const file = process.env[DEVICE_VERSION_FILE_ENV];
  if (!releaseVersionCache && file) {
    try {
      const raw = ShellHelper.fileExists(file) ? ShellHelper.readFile(file) : ShellHelper.execOnHost(`cat ${file}`, '');
      const version = JSON.parse(raw)?.version;
      releaseVersionCache = typeof version === 'string' && version ? version : null;
    } catch (error) {
      console.warn(`Failed to read release version from ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return releaseVersionCache;
}

/** Compare dotted numeric versions of any length: -1, 0 or 1 */
export function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);
  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const a = parts1[i] || 0;
    const b = parts2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

/**
 * Whether a dotted numeric version satisfies a range of whitespace-joined clauses, each with >=, <=, >, < or =.
 *
 * @example
 * releaseSatisfies('26.05.1.0', '>=26.01.0.0 <27.0.0.0') // true
 */
export function releaseSatisfies(version: string, range: string): boolean {
  for (const clause of range.trim().split(/\s+/)) {
    const m = clause.match(/^(>=|<=|>|<|=)(.+)$/);
    if (!m) {
      console.warn(`Invalid version constraint clause: "${clause}" (expected an operator: >=, <=, >, <, =)`);
      return false;
    }
    const cmp = compareVersions(version, m[2]);
    const ok = { '>=': cmp >= 0, '<=': cmp <= 0, '>': cmp > 0, '<': cmp < 0, '=': cmp === 0 }[m[1]];
    if (!ok) return false;
  }
  return true;
}

/**
 * Whether the device satisfies ALL the given version constraints. Pass the result to vitest's
 * `it.runIf` / `it.skipIf` / `describe.runIf`, so tests that don't apply are reported as skipped.
 *
 * Also useful for known defects: `(matchesVersion({ images: { 'my-api': '<2.4.5' } }) ? it.fails : it)(...)` keeps
 * the run green on affected versions and fails loudly once the defect is fixed there, so the guard gets removed.
 */
export function matchesVersion(constraints: VersionConstraints): boolean {
  if (constraints.release) {
    const release = getReleaseVersion();
    if (!release || !releaseSatisfies(release, constraints.release)) return false;
  }
  for (const [image, range] of Object.entries(constraints.images ?? {})) {
    const installed = getComponentVersion(image);
    if (!installed || !semver.satisfies(installed, range)) return false;
  }
  return true;
}

/**
 * In-test guard for constraints worked out inside the test body: skips the current test when they aren't met.
 * For static constraints prefer `it.runIf(matchesVersion({...}))`.
 *
 * @example
 * it('does the v2 thing', (ctx) => {
 *   requireMatchingVersion({ images: { 'my-api': '>=2.0.0' } }, ctx);
 * });
 */
export function requireMatchingVersion(constraints: VersionConstraints, testContext?: { skip: () => void }): void {
  if (matchesVersion(constraints)) return;
  const summary = describeConstraints(constraints);
  console.log(`Skipping test, version constraint not satisfied: ${summary}`);
  if (testContext?.skip) testContext.skip();
  else throw new Error(`SKIP: version constraint not satisfied (${summary})`);
}

function describeConstraints(constraints: VersionConstraints): string {
  const parts: string[] = [];
  if (constraints.release) parts.push(`release ${constraints.release} (have ${getReleaseVersion() ?? 'unknown'})`);
  for (const [image, range] of Object.entries(constraints.images ?? {})) {
    parts.push(`${image} ${range} (have ${getComponentVersion(image) ?? 'not running'})`);
  }
  return parts.join(', ');
}

/**
 * Clear the cached versions (useful for testing)
 */
export function clearVersionCache() {
  componentVersionsCache = undefined;
  releaseVersionCache = undefined;
}
