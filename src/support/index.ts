/**
 * Support Index
 *
 * Main entry point for test support utilities.
 * Import everything you need from this single file.
 */

// Export browser setup
export { BrowserSetup } from './utils/browser-setup';

// Export screenshot evidence
export { Evidence, withScreenshots } from './utils/evidence';

// Export page manager
export { PageManager } from './utils/page-manager';

// Export config
export { webUiConfig, type WebUiConfig } from './config/web-ui.config';

// Re-export Playwright expect for convenience
export { expect } from '@playwright/test';

// Re-export Playwright types so tests don't need to import from 'playwright'
export type { Browser, BrowserContext, Page } from 'playwright';
