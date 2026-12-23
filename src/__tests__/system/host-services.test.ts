import { describe, it, expect, beforeAll } from 'vitest';
import { ShellHelper } from '../../helpers';

/**
 * Host system tests
 *
 * Demonstrates asserting on the state of the host OS from inside the test
 * container using ShellHelper.execOnHost (nsenter into the host's namespaces).
 *
 * IGNORED_FAILED_UNITS: comma-separated systemd units known to be failed on this kind of host and not the
 * device's concern (e.g. mnt.mount on GitHub-hosted runners), so the check still catches any other failure.
 */
describe('System - Host Services', () => {
  let systemdAvailable = false;

  beforeAll(() => {
    systemdAvailable = ShellHelper.execOnHost('which systemctl').includes('systemctl');
  });

  it('should be able to run commands on the host', () => {
    const hostname = ShellHelper.execOnHost('hostname');
    expect(hostname).toBeTruthy();
    console.log(`Host hostname: ${hostname}`);

    const uptime = ShellHelper.execOnHost('uptime');
    expect(uptime).toBeTruthy();
    console.log(`Host uptime: ${uptime}`);
  });

  it('should not have failed systemd units', ctx => {
    // Reported as skipped, not passed, when the host has no systemd
    if (!systemdAvailable) ctx.skip(true, 'systemctl not found on host');

    const ignored = new Set((process.env.IGNORED_FAILED_UNITS ?? '').split(',').map(u => u.trim()).filter(Boolean));
    const failed = ShellHelper.execOnHost('systemctl list-units --state=failed --no-legend --plain');
    const failedUnits = failed
      .split('\n')
      .filter(line => line.trim().length > 0)
      .filter(line => !ignored.has(line.trim().split(/\s+/)[0]));
    if (ignored.size) console.log(`Ignoring known failed units: ${[...ignored].join(', ')}`);

    if (failedUnits.length > 0) {
      console.error('Failed units:');
      failedUnits.forEach(unit => console.error(`  - ${unit}`));
    }

    expect(failedUnits).toHaveLength(0);
    console.log('No failed systemd units');
  });

  it('should have the Docker daemon running on the host', ctx => {
    if (!systemdAvailable) ctx.skip(true, 'systemctl not found on host');

    const status = ShellHelper.execOnHost('systemctl is-active docker');
    expect(status.trim()).toBe('active');
    console.log('Docker daemon is active');
  });

  it('should have sufficient free disk space', () => {
    // Fail if the root filesystem is more than 90% full
    const usage = ShellHelper.execOnHost("df -P / | awk 'NR==2 {print $5}'").replace('%', '');
    const percentUsed = parseInt(usage, 10);

    expect(percentUsed).toBeGreaterThan(0);
    console.log(`Root filesystem usage: ${percentUsed}%`);
    expect(percentUsed).toBeLessThan(90);
  });
});
