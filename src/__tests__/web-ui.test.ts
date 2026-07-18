/**
 * Web UI Tests
 *
 * Example Playwright tests for a web UI accessible from the device — this can
 * be a UI served by the device itself or by a peripheral on its network.
 * Tests run headless inside the test container; point WEB_UI_URL (plus
 * WEB_UI_USERNAME / WEB_UI_PASSWORD for HTTP Basic Auth) at the target UI.
 */

import { describe, it, beforeAll, afterAll } from 'vitest';
import { PageManager, webUiConfig, expect } from '../support';

describe('Web UI Tests', () => {
  let pages: PageManager;

  beforeAll(async () => {
    // Setup browser and initialize all page objects
    pages = await PageManager.create();
  });

  afterAll(async () => {
    if (pages) {
      await pages.cleanup();
    }
  });

  it('should authenticate and display the home page', async () => {
    console.log(`Testing web UI at: ${webUiConfig.baseUrl}`);

    // Navigate to home page (HTTP Basic Auth is handled by the browser context)
    await pages.homePage.visit();

    // Verify page loaded
    await pages.homePage.shouldBeLoaded();

    // Verify welcome header is visible
    await pages.homePage.shouldShowWelcomeHeader();

    // Verify page contains welcome text
    await pages.homePage.shouldContainWelcomeText();
  });
});
