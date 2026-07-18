/**
 * Device file paths and directories
 *
 * Centralized constants for all file paths on the device under test.
 * Adjust these to match your device's filesystem layout.
 */

// Base directories
export const DEVICE_HOME = '/home/device';
export const DEVICE_APPS_DIR = '/home/device/device-apps';

// Configuration files
export const CONFIG_PATH = '/home/device/device-apps/config/installed/config.json';
export const MANIFEST_PATH = '/home/device/device-apps/current/manifest.json';

// System files
export const HOSTNAME_PATH = '/etc/hostname';

// Database files
export const LOCAL_API_SQLITE_DB_PATH = 'local-api-db/local-api.sqlite';

// Log directories
export const LOGS_DIR = '/home/device/device-apps/logs';
