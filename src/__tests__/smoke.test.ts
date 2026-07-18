import { describe, it, expect } from 'vitest';
import { ShellHelper, DockerHelper } from '../helpers';
import { DEVICE_APPS_DIR } from '../constants';

/**
 * Smoke tests - Quick sanity checks that the test environment itself works:
 * we are on the device, we can reach the host, and we can drive Docker.
 */
describe('Smoke Tests', () => {
  it('should be running on a device', () => {
    // Check if we can execute basic commands on the host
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
    expect(containers.length).toBeGreaterThan(0);

    console.log(`Running containers (${containers.length}):`);
    containers.forEach(c => {
      console.log(`  - ${c.name} (${c.image}) - ${c.status}`);
    });
  });

  it('should have required tools available in the test container', () => {
    expect(ShellHelper.test('which node')).toBe(true);
    expect(ShellHelper.test('which sqlite3')).toBe(true);
    expect(ShellHelper.test('which docker')).toBe(true);

    console.log(`Node: ${ShellHelper.exec('node --version')}`);
    console.log(`SQLite: ${ShellHelper.exec('sqlite3 --version')}`);
    console.log(`Docker: ${ShellHelper.exec('docker --version')}`);
  });
});
