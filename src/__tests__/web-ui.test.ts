/**
 * Web UI Tests
 *
 * Example Playwright tests for a web UI accessible from the device — this can
 * be a UI served by the device itself or by a peripheral on its network.
 * Tests run headless inside the test container; point WEB_UI_URL (plus
 * WEB_UI_USERNAME / WEB_UI_PASSWORD for HTTP Basic Auth) at the target UI.
 */

import { describe, it, beforeAll, afterAll } from 'vitest';
import { PageManager, webUiConfig, withScreenshots } from '../support';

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

  // withScreenshots: ends with an "end-passed" / "end-failed" screenshot attached to the test's result
  it('should authenticate and display the home page', withScreenshots(async () => {
    console.log(`Testing web UI at: ${webUiConfig.baseUrl}`);

    // Navigate to home page (HTTP Basic Auth is handled by the browser context)
    await pages.homePage.visit();

    // Verify page loaded
    await pages.homePage.shouldBeLoaded();

    // Verify welcome header is visible
    await pages.homePage.shouldShowWelcomeHeader();

    // Verify page contains welcome text
    await pages.homePage.shouldContainWelcomeText();

    // Evidence of what the test saw, saved under test-results/screenshots/
    await pages.screenshot('home-page');
  }));
});
