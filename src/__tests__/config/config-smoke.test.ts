import { describe, it, expect } from 'vitest';
import { ShellHelper } from '../../helpers';
import { CONFIG_PATH, DEVICE_APPS_DIR, HOSTNAME_PATH } from '../../constants';

describe('Config - Configuration Files', () => {

  it('should have config.json file present', () => {
    const exists = ShellHelper.fileExists(CONFIG_PATH);

    expect(exists).toBe(true);

    console.log(`Config file exists at ${CONFIG_PATH}`);
  });

  it('should have valid JSON in config.json', () => {
    const config = ShellHelper.readJson(CONFIG_PATH);

    expect(config).toBeTruthy();
    expect(typeof config).toBe('object');

    console.log('Config file is valid JSON');
  });

  it('should have required config fields', () => {
    const config = ShellHelper.readJson<any>(CONFIG_PATH);

    // Check for required top-level fields
    expect(config).toHaveProperty('mqtt');
    expect(config).toHaveProperty('services');

    // Check MQTT config
    expect(config.mqtt).toHaveProperty('host');

    console.log(`MQTT Host: ${config.mqtt.host}`);
    console.log(`All required config fields present`);
  });

  it('should have /etc/hostname configured', () => {
    const hostname = ShellHelper.execOnHost(`cat ${HOSTNAME_PATH}`);

    expect(hostname).toBeTruthy();
    expect(hostname.length).toBeGreaterThan(0);

    console.log(`Hostname: ${hostname}`);
    console.log('Hostname is configured');
  });

  it('should have device-apps directory structure', () => {
    const paths = [
      DEVICE_APPS_DIR,
      `${DEVICE_APPS_DIR}/config`,
      `${DEVICE_APPS_DIR}/current`,
    ];

    paths.forEach(path => {
      const exists = ShellHelper.dirExists(path);
      expect(exists).toBe(true);
      console.log(`Directory exists: ${path}`);
    });
  });
});
