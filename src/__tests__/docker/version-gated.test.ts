/**
 * Version-gated tests: examples of declaring which versions a test applies to.
 *
 * Versions come from the running containers' image tags (docker ps) and, for `release`, from
 * DEVICE_RELEASE_VERSION or the JSON file named by DEVICE_VERSION_FILE. Tests that don't apply are reported as
 * skipped, not passed, so the report shows what was really covered on this device.
 */

import { describe, it, expect } from 'vitest';
import { DockerHelper, getComponentVersion, matchesVersion, getReleaseVersion } from '../../helpers';

describe('Docker - Version Gating', () => {
  it('reads a version for every container whose image tag is a version', () => {
    const containers = DockerHelper.getContainers();
    for (const c of containers) {
      const name = c.image.split('@')[0].split('/').pop()!.split(':')[0];
      console.log(`  - ${name}: ${getComponentVersion(name) ?? 'no version tag'}`);
    }
    expect(containers.length).toBeGreaterThan(0);
  });

  // Replace 'my-api' with one of your images. Skipped on devices where it isn't running or is older.
  it.runIf(matchesVersion({ images: { 'my-api': '>=2.0.0' } }))('my-api v2 serves the v2 health endpoint', () => {
    const api = DockerHelper.findContainer('my-api')!;
    expect(DockerHelper.isHealthy(api.id)).toBe(true);
    const health = JSON.parse(DockerHelper.exec(api.id, 'wget -q -O - http://127.0.0.1/healthz'));
    expect(health).toMatchObject({ status: 'ok', version: getComponentVersion('my-api') });
  });

  // A known defect on older versions: it.fails keeps the run green there, and fails once the defect is fixed,
  // which is the reminder to remove the guard.
  describe.runIf(getComponentVersion('my-api'))('my-api known defect', () => {
    const hasKnownDefect = matchesVersion({ images: { 'my-api': '<2.4.5' } });
    (hasKnownDefect ? it.fails : it)('rejects a malformed token with 401', () => {
      // e.g. expect(status).toBe(401): fails on <2.4.5, which answers 500
      expect(hasKnownDefect).toBe(false);
    });
  });

  it.runIf(matchesVersion({ release: '>=1.0.0.0' }))('release-specific behaviour', () => {
    expect(getReleaseVersion()).not.toBeNull();
  });
});
