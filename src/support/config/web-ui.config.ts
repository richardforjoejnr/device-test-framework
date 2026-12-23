/**
 * Web UI Configuration
 *
 * Centralized configuration for testing any web UI served by the device
 * (or by peripherals reachable from the device). Point WEB_UI_URL at
 * whatever UI you want to drive with Playwright.
 */

export interface WebUiConfig {
  baseUrl: string;
  username: string;
  password: string;
}

export const webUiConfig: WebUiConfig = {
  baseUrl: process.env.WEB_UI_URL || 'http://192.168.1.101',
  username: process.env.WEB_UI_USERNAME || 'DUMMY_USERNAME',
  password: process.env.WEB_UI_PASSWORD || 'DUMMY_PASSWORD',
};

export const browserLaunchOptions = {
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu'
  ]
};

const viewport = { width: 1280, height: 720 };

/**
 * Optional video of every browser session, for debugging a device UI you can't watch live:
 * WEB_UI_VIDEO=on records to WEB_UI_VIDEO_DIR (default test-results/videos) at WEB_UI_VIDEO_FPS frames per second
 * (default 10: small files, still readable). Videos are saved when the context closes (PageManager.cleanup).
 */
export const videoOptions =
  (process.env.WEB_UI_VIDEO ?? '').toLowerCase() === 'on'
    ? {
        recordVideo: {
          dir: process.env.WEB_UI_VIDEO_DIR || 'test-results/videos',
          size: viewport,
          fps: Number(process.env.WEB_UI_VIDEO_FPS) || 10,
        },
      }
    : {};

export const contextOptions = {
  ignoreHTTPSErrors: true,
  viewport,
  ...videoOptions,
};
