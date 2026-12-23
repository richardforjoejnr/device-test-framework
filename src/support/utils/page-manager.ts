/**
 * Page Manager
 *
 * Centralized place to instantiate and manage all page objects.
 * Add new pages here as you create them.
 */

import type { Page, Browser, BrowserContext } from 'playwright';
import { webUiConfig } from '../config/web-ui.config';
import { BrowserSetup } from './browser-setup';
import { Evidence } from './evidence';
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
   * @param credentials - optional HTTP auth instead of WEB_UI_USERNAME / WEB_UI_PASSWORD
   */
  static async create({ credentials }: { credentials?: { username: string; password: string } } = {}): Promise<PageManager> {
    const { browser, context, page } = await BrowserSetup.setup(credentials);
    Evidence.activePage = page;
    return new PageManager(browser, context, page);
  }

  /**
   * Save a full-page screenshot of what the browser shows now, as evidence (see Evidence). Never fails the test.
   * @param label - what it shows, e.g. 'settings-saved'; becomes part of the file name
   */
  async screenshot(label: string): Promise<string | undefined> {
    return Evidence.screenshot(this.page, label);
  }

  /**
   * Cleanup all browser resources
   */
  async cleanup(): Promise<void> {
    if (Evidence.activePage === this.page) Evidence.activePage = undefined;
    await BrowserSetup.teardown();
  }
}
