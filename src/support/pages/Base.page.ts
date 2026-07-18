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
   * @param path - Path to navigate to (e.g., '/main.html')
   * @param options - Optional navigation options
   */
  async goto(path: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }) {
    const url = `${this.baseUrl}${path}`;
    await this.page.goto(url, {
      waitUntil: options?.waitUntil || 'networkidle',
      timeout: 30000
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
    expect(this.page.url()).toContain(urlFragment);
  }

  /**
   * Get text content from body
   */
  async getBodyText(): Promise<string | null> {
    return await this.page.textContent('body');
  }

  /**
   * Take a screenshot
   */
  async screenshot(path: string) {
    await this.page.screenshot({ path, fullPage: true });
  }

  /**
   * Close the page
   */
  async close() {
    await this.page.close();
  }
}
