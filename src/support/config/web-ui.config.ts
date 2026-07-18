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

export const contextOptions = {
  ignoreHTTPSErrors: true,
  viewport: { width: 1280, height: 720 }
};
