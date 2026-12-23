import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DockerHelper } from '../helpers/docker.helper';
import { ShellHelper } from '../helpers/shell.helper';
import {
  clearVersionCache,
  compareVersions,
  getComponentVersion,
  getReleaseVersion,
  matchesVersion,
  parseImageVersion,
  releaseSatisfies,
  requireMatchingVersion,
  DEVICE_RELEASE_VERSION_ENV,
  DEVICE_VERSION_FILE_ENV,
  checkContainer,
  clearContainerCache,
  requireContainer,
} from '../helpers/test-conditions.helper';

const container = (image: string) => ({ id: image, name: image, image, status: 'Up 1 hour', created: '' });

describe('parseImageVersion', () => {
  it.each([
    ['my-api:2.4.0', { name: 'my-api', version: '2.4.0' }],
    ['registry.example.com/team/My-Api:v2.4.0', { name: 'my-api', version: '2.4.0' }],
    ['my-api:1.1', { name: 'my-api', version: '1.1.0' }],
    ['my-api:v3.0.0-rc.1@sha256:abc', { name: 'my-api', version: '3.0.0' }],
    ['localhost:5000/my-api:1.2.3', { name: 'my-api', version: '1.2.3' }],
  ])('%s', (image, expected) => {
    expect(parseImageVersion(image)).toEqual(expected);
  });

  it.each(['my-api', 'my-api:latest', 'my-api:pr-175_5f345ce', 'my-api:sha-abc', 'my-api:7'])(
    'ignores %s (no version tag)',
    image => {
      expect(parseImageVersion(image)).toBeNull();
    },
  );
});

describe('compareVersions', () => {
  it.each([
    ['1.0.0', '1.0.0', 0],
    ['1.0', '1.0.0', 0],
    ['1.2.0', '1.10.0', -1],
    ['26.05.1.0', '26.05.0.9', 1],
    ['2', '1.9.9', 1],
  ])('%s vs %s = %d', (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected);
  });
});

describe('releaseSatisfies', () => {
  it.each([
    ['26.05.1.0', '>=26.01.0.0', true],
    ['26.05.1.0', '>=26.01.0.0 <26.05.1.0', false],
    ['26.05.1.0', '>=26.01.0.0 <=26.05.1.0', true],
    ['26.05.1.0', '>26.05.1.0', false],
    ['26.05.1.0', '<27', true],
    ['26.05.1.0', '=26.5.1.0', true],
    ['26.05.1.0', '=26.05.1.1', false],
    ['26.05.1.0', '  >=26.0.0.0   <27.0.0.0 ', true],
  ])('%s in "%s" is %s', (version, range, expected) => {
    expect(releaseSatisfies(version, range)).toBe(expected);
  });

  it('rejects a clause without an operator', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(releaseSatisfies('1.0.0.0', '1.0.0.0')).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Invalid version constraint clause'));
  });
});

describe('matchesVersion', () => {
  beforeEach(() => {
    clearVersionCache();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(DockerHelper, 'getContainers').mockReturnValue([
      container('my-api:2.4.0'),
      container('worker:v1.1'),
      container('web:latest'),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    clearVersionCache();
  });

  it('matches when every image range is satisfied', () => {
    expect(matchesVersion({ images: { 'my-api': '>=2.0.0', worker: '^1.0.0' } })).toBe(true);
  });

  it('does not match when one range fails', () => {
    expect(matchesVersion({ images: { 'my-api': '>=2.0.0', worker: '>=2.0.0' } })).toBe(false);
  });

  it('does not match an image that is not running or has no version tag', () => {
    expect(matchesVersion({ images: { missing: '*' } })).toBe(false);
    expect(matchesVersion({ images: { web: '*' } })).toBe(false);
  });

  it('matches empty constraints', () => {
    expect(matchesVersion({})).toBe(true);
  });

  it('reads docker ps once per run', () => {
    getComponentVersion('my-api');
    getComponentVersion('worker');
    expect(DockerHelper.getContainers).toHaveBeenCalledTimes(1);
  });

  it('copes with docker being unavailable', () => {
    vi.mocked(DockerHelper.getContainers).mockImplementation(() => {
      throw new Error('docker: not found');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getComponentVersion('my-api')).toBeNull();
  });

  it('uses the pinned release version', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '26.05.1.0');
    expect(matchesVersion({ release: '>=26.01.0.0' })).toBe(true);
    expect(matchesVersion({ release: '<26.01.0.0' })).toBe(false);
  });

  it('does not match a release range when the release is unknown', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '');
    expect(getReleaseVersion()).toBeNull();
    expect(matchesVersion({ release: '>=0' })).toBe(false);
  });

  it('reads the release from the version file', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '/opt/device/manifest.json');
    vi.spyOn(ShellHelper, 'fileExists').mockReturnValue(true);
    vi.spyOn(ShellHelper, 'readFile').mockReturnValue('{"version":"3.2.1"}');
    expect(getReleaseVersion()).toBe('3.2.1');
  });

  it('treats an unreadable version file as unknown', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '/opt/device/manifest.json');
    vi.spyOn(ShellHelper, 'fileExists').mockReturnValue(true);
    vi.spyOn(ShellHelper, 'readFile').mockReturnValue('not json');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getReleaseVersion()).toBeNull();
  });

  it('requireMatchingVersion skips through the test context and explains why', () => {
    const skip = vi.fn();
    requireMatchingVersion({ images: { 'my-api': '>=3.0.0', missing: '*' } }, { skip });
    expect(skip).toHaveBeenCalledOnce();
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('my-api >=3.0.0 (have 2.4.0), missing * (have not running)'),
    );
  });

  it('requireMatchingVersion throws without a test context, and does nothing when satisfied', () => {
    expect(() => requireMatchingVersion({ images: { 'my-api': '>=3.0.0' } })).toThrow(/SKIP: version constraint/);
    const skip = vi.fn();
    requireMatchingVersion({ images: { 'my-api': '>=2.0.0' } }, { skip });
    expect(skip).not.toHaveBeenCalled();
  });
});

describe('version parsing edge cases', () => {
  it.each(['my-api:build1.2.3', 'my-api:1.2foo', 'my-api:x2.0'])('%s is not a version tag', image => {
    expect(parseImageVersion(image)).toBeNull();
  });

  it.each([
    ['my-api:12.34', '12.34.0'],
    ['my-api:1.2.34', '1.2.34'],
    ['my-api:V1.2.3', '1.2.3'],
  ])('%s -> %s', (image, version) => {
    expect(parseImageVersion(image)?.version).toBe(version);
  });

  it('compares versions of different lengths', () => {
    expect(compareVersions('1.0.1', '1.0')).toBe(1);
    expect(compareVersions('1.0', '1.0.1')).toBe(-1);
  });

  it.each([
    ['26.05.1.1', '>26.05.1.0', true],
    ['26.05.1.0', '<26.05.1.0', false],
    ['26.05.1.0', '<=26.05.0.9', false],
    ['26.05.0.9', '>=26.05.1.0', false],
  ])('%s in "%s" is %s', (version, range, expected) => {
    expect(releaseSatisfies(version, range)).toBe(expected);
  });

  it('rejects a clause with text before the operator', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(releaseSatisfies('2.0.0.0', 'v>=1.0.0.0')).toBe(false);
  });
});

describe('release version sources', () => {
  beforeEach(() => clearVersionCache());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    clearVersionCache();
  });

  it('trims the pinned release version and caches it', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '  26.05.1.0 \n');
    expect(getReleaseVersion()).toBe('26.05.1.0');
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '1.0.0.0');
    expect(getReleaseVersion()).toBe('26.05.1.0');
  });

  it('reads the version file on the host when the test container cannot see it', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '/opt/device/manifest.json');
    vi.spyOn(ShellHelper, 'fileExists').mockReturnValue(false);
    const onHost = vi.spyOn(ShellHelper, 'execOnHost').mockReturnValue('{"version":"4.0.0"}');
    expect(getReleaseVersion()).toBe('4.0.0');
    expect(onHost).toHaveBeenCalledWith('cat /opt/device/manifest.json', '');
  });

  it.each(['{"version":""}', '{"version":4}', '{}'])('treats %s as unknown', raw => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '/v.json');
    vi.spyOn(ShellHelper, 'fileExists').mockReturnValue(true);
    vi.spyOn(ShellHelper, 'readFile').mockReturnValue(raw);
    expect(getReleaseVersion()).toBeNull();
  });

  it('warns when the version file or docker cannot be read', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '/v.json');
    vi.spyOn(ShellHelper, 'fileExists').mockReturnValue(true);
    vi.spyOn(ShellHelper, 'readFile').mockReturnValue('{');
    getReleaseVersion();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Failed to read release version from /v.json'));

    vi.spyOn(DockerHelper, 'getContainers').mockImplementation(() => {
      throw new Error('docker: not found');
    });
    getComponentVersion('x');
    expect(warn).toHaveBeenCalledWith('Failed to read component versions: docker: not found');
  });

  it('explains an unmet release constraint', () => {
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '');
    vi.stubEnv(DEVICE_VERSION_FILE_ENV, '');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    requireMatchingVersion({ release: '>=2.0.0.0' }, { skip: () => {} });
    expect(log).toHaveBeenCalledWith('Skipping test, version constraint not satisfied: release >=2.0.0.0 (have unknown)');

    clearVersionCache();
    vi.stubEnv(DEVICE_RELEASE_VERSION_ENV, '1.0.0.0');
    requireMatchingVersion({ release: '>=2.0.0.0' }, { skip: () => {} });
    expect(log).toHaveBeenLastCalledWith('Skipping test, version constraint not satisfied: release >=2.0.0.0 (have 1.0.0.0)');
  });
});

describe('requireContainer', () => {
  beforeEach(() => {
    clearContainerCache();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearContainerCache();
  });

  it('does not skip when the container is there, and caches the lookup', () => {
    const find = vi.spyOn(DockerHelper, 'findContainer').mockReturnValue(container('db:1.0.0'));
    expect(requireContainer('db')).toBe(false);
    expect(checkContainer('db')).toEqual({ exists: true, containerId: 'db:1.0.0' });
    expect(find).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith("✓ Container 'db' found (db:1.0.0)");
  });

  it('skips when it is missing', () => {
    vi.spyOn(DockerHelper, 'findContainer').mockReturnValue(null);
    expect(requireContainer('db')).toBe(true);
    expect(checkContainer('db')).toEqual({ exists: false, reason: "Container 'db' not found" });
    expect(console.log).toHaveBeenCalledWith("⚠️  Skipping tests - Container 'db' not found");
  });

  it('skips when docker fails, with the reason', () => {
    vi.spyOn(DockerHelper, 'findContainer').mockImplementation(() => {
      throw new Error('permission denied');
    });
    expect(checkContainer('db')).toEqual({ exists: false, reason: 'permission denied' });
    expect(requireContainer('db')).toBe(true);
  });

  it('clearContainerCache forces a new lookup', () => {
    const find = vi.spyOn(DockerHelper, 'findContainer').mockReturnValue(null);
    checkContainer('db');
    clearContainerCache();
    checkContainer('db');
    expect(find).toHaveBeenCalledTimes(2);
  });
});
