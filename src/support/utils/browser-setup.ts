/**
 * Browser Setup Utility
 *
 * Handles browser, context, and page initialization with HTTP Basic Auth
 */

import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { webUiConfig, browserLaunchOptions, contextOptions } from '../config/web-ui.config';

export class BrowserSetup {
  private static browser: Browser | null = null;
  private static context: BrowserContext | null = null;
  private static page: Page | null = null;

  /**
   * Initialize browser, context, and page
   * @param credentials - HTTP auth to use instead of WEB_UI_USERNAME / WEB_UI_PASSWORD (e.g. a login with the rights
   * a particular page needs)
   */
  static async setup(credentials?: { username: string; password: string }): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
    // Launch browser
    this.browser = await chromium.launch(browserLaunchOptions);

    // Create context with HTTP Basic Auth
    this.context = await this.browser.newContext({
      httpCredentials: {
        username: credentials?.username ?? webUiConfig.username,
        password: credentials?.password ?? webUiConfig.password
      },
      ...contextOptions
    });

    // Create page
    this.page = await this.context.newPage();

    return {
      browser: this.browser,
      context: this.context,
      page: this.page
    };
  }

  /**
   * Cleanup browser resources
   */
  static async teardown(): Promise<void> {
    if (this.page) {
      await this.page.close();
      this.page = null;
    }

    if (this.context) {
      await this.context.close();
      this.context = null;
    }

    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  /**
   * Get current instances (useful for accessing in tests)
   */
  static getInstances() {
    return {
      browser: this.browser,
      context: this.context,
      page: this.page
    };
  }
}
