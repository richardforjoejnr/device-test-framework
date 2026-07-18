/**
 * Page Manager
 *
 * Centralized place to instantiate and manage all page objects.
 * Add new pages here as you create them.
 */

import type { Page, Browser, BrowserContext } from 'playwright';
import { webUiConfig } from '../config/web-ui.config';
import { BrowserSetup } from './browser-setup';
import { HomePage } from '../pages/Home.page';
// Import other pages here as you create them
// import { SettingsPage } from '../pages/Settings.page';

export class PageManager {
  public homePage: HomePage;
  public browser: Browser;
  public context: BrowserContext;
  public page: Page;
  // Add other page objects here
  // public settingsPage: SettingsPage;

  private constructor(browser: Browser, context: BrowserContext, page: Page) {
    this.browser = browser;
    this.context = context;
    this.page = page;

    // Instantiate all page objects
    this.homePage = new HomePage(page, webUiConfig);
    // this.settingsPage = new SettingsPage(page, webUiConfig);
  }

  /**
   * Initialize the PageManager with browser setup
   */
  static async create(): Promise<PageManager> {
    const { browser, context, page } = await BrowserSetup.setup();
    return new PageManager(browser, context, page);
  }

  /**
   * Cleanup all browser resources
   */
  async cleanup(): Promise<void> {
    await BrowserSetup.teardown();
  }
}
