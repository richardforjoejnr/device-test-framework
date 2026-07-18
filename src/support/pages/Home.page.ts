/**
 * HomePage - Page object for the device web UI home/welcome page
 *
 * Represents the main landing page after authentication (main.html)
 */

import type { Locator, Page } from 'playwright';
import { expect } from '@playwright/test';
import { BasePage, BasePageConfig } from './Base.page';

export class HomePage extends BasePage {
  constructor(page: Page, config: BasePageConfig) {
    super(page, config);
  }

  /*
  #############
  # Locators
  #############
  */

  get welcomeHeader(): Locator {
    return this.page.locator('td.main_header1').filter({ hasText: 'Welcome' }).first();
  }

  get systemInfoTable(): Locator {
    return this.page.locator('table').first();
  }

  /*
  #############
  # Actions
  #############
  */

  /**
   * Navigate to the home page (main.html)
   *
   * Login is handled automatically via HTTP Basic Auth in the browser context.
   * Tests don't need to worry about authentication - just call visit() and
   * you'll be on the authenticated home page.
   *
   * @param targetIp - Optional IP address of the target UI host (e.g., "192.168.1.101")
   *                     If provided, overrides the configured baseUrl for this request
   */
  async visit(targetIp?: string) {
    if (targetIp) {
      await this.page.goto(`http://${targetIp}/main.html`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });
    } else {
      await this.goto('/main.html');
    }
  }

  /*
  #############
  # Assertions
  #############
  */

  /**
   * Assert that the welcome header is visible
   */
  async shouldShowWelcomeHeader() {
    await expect(this.welcomeHeader).toBeVisible();
  }

  /**
   * Assert that the page is loaded
   */
  async shouldBeLoaded() {
    await this.assertUrlContains('/main.html');
  }

  /**
   * Assert that the page title is present
   */
  async shouldHaveTitle() {
    const title = await this.page.title();
    expect(title).toBeTruthy();
  }

  /**
   * Assert that the body contains welcome text
   */
  async shouldContainWelcomeText() {
    const bodyText = await this.getBodyText();
    expect(bodyText).toContain('Welcome');
  }
}
