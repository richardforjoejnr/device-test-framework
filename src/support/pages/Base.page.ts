/**
 * BasePage - Base class for all page objects
 *
 * Provides common functionality for all pages including:
 * - HTTP Basic Auth authentication
 * - Navigation helpers
 * - Common locators
 */

import type { Page } from 'playwright';
import { expect } from '@playwright/test';

export interface BasePageConfig {
  baseUrl: string;
  username?: string;
  password?: string;
}

export class BasePage {
  protected page: Page;
  protected baseUrl: string;
  protected username: string;
  protected password: string;

  constructor(page: Page, config: BasePageConfig) {
    this.page = page;
    this.baseUrl = config.baseUrl;
    this.username = config.username || 'dummy';
    this.password = config.password || 'dummy';
  }

  /**
   * Navigate to a specific path
   *
   * Authentication is handled automatically via HTTP Basic Auth configured
   * in the browser context (see BrowserSetup). Tests don't need to worry
   * about login - just call goto() or visit() and you're authenticated.
   *
   * Waits for `load` by default: `networkidle` never settles on UIs that poll, so assert on what the page shows
   * instead (web-first assertions wait for it).
   *
   * @param path - Path to navigate to (e.g., '/main.html')
   * @param options - waitUntil, and an AbortSignal to cancel the navigation early (e.g. when the device is going
   * down for a reboot the test started)
   */
  async goto(path: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'; signal?: AbortSignal }) {
    const url = `${this.baseUrl}${path}`;
    await this.page.goto(url, {
      waitUntil: options?.waitUntil || 'load',
      timeout: 30000,
      signal: options?.signal,
    });
  }

  /**
   * Wait for the page to load completely
   */
  async waitForPageToLoad() {
    await this.page.waitForLoadState('domcontentloaded');
  }

  /**
   * Get the current page URL
   */
  getUrl(): string {
    return this.page.url();
  }

  /**
   * Check if current URL contains a specific string
   */
  async assertUrlContains(urlFragment: string) {
    // Web-first: retries until the URL matches (e.g. after a redirect), instead of checking once
    await expect(this.page).toHaveURL(new RegExp(urlFragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }

  /**
   * Get text content from body
   */
  async getBodyText(): Promise<string | null> {
    return await this.page.textContent('body');
  }

  /**
   * Take a screenshot to a path of your choosing; a .webp path saves lossy WebP (smaller), else PNG.
   * For evidence of what a test saw, prefer PageManager.screenshot(label), which files it per test and retry.
   */
  async screenshot(path: string) {
    await this.page.screenshot({ path, fullPage: true, ...(path.endsWith('.webp') ? { type: 'webp' as const, quality: 80 } : {}) });
  }

  /**
   * Close the page
   */
  async close() {
    await this.page.close();
  }
}
