import { describe, it, expect } from 'vitest';
import { ShellHelper } from '../../helpers';
import { APP_CONFIG_PATH, DEVICE_APPS_DIR, HOSTNAME_PATH } from '../../constants';

/**
 * Example config-validation tests.
 *
 * APP_CONFIG_PATH is a dummy path — point it (and the assertions below) at
 * whatever configuration file(s) your device's applications actually use.
 */
describe('Config - Configuration Files', () => {

  it('should have the app config file present', () => {
    const exists = ShellHelper.fileExists(APP_CONFIG_PATH);

    expect(exists).toBe(true);

    console.log(`Config file exists at ${APP_CONFIG_PATH}`);
  });

  it('should have valid JSON in the app config file', () => {
    const config = ShellHelper.readJson(APP_CONFIG_PATH);

    expect(config).toBeTruthy();
    expect(typeof config).toBe('object');

    console.log('Config file is valid JSON');
  });

  it('should have required config fields', () => {
    const config = ShellHelper.readJson<any>(APP_CONFIG_PATH);

    // Check for the top-level fields your device config must contain
    expect(config).toHaveProperty('services');

    console.log(`Configured services: ${Object.keys(config.services).join(', ')}`);
    console.log('All required config fields present');
  });

  it('should have /etc/hostname configured', () => {
    const hostname = ShellHelper.execOnHost(`cat ${HOSTNAME_PATH}`);

    expect(hostname).toBeTruthy();
    expect(hostname.length).toBeGreaterThan(0);

    console.log(`Hostname: ${hostname}`);
    console.log('Hostname is configured');
  });

  it('should have the expected directory structure', () => {
    const paths = [
      DEVICE_APPS_DIR,
      `${DEVICE_APPS_DIR}/config`,
      `${DEVICE_APPS_DIR}/logs`,
    ];

    paths.forEach(path => {
      const exists = ShellHelper.dirExists(path);
      expect(exists).toBe(true);
      console.log(`Directory exists: ${path}`);
    });
  });
});
