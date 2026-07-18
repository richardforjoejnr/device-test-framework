# Support Directory Structure

This directory contains the supporting code for Playwright tests for web UIs served by (or reachable from) the device.

## Directory Structure

```
support/
├── config/         # Configuration files
├── pages/          # Page Object Models (POM)
├── utils/          # Utility functions and helpers
├── index.ts        # Main entry point (exports everything)
└── README.md       # This file
```

## Quick Start

Import everything you need from the support folder:

```typescript
import { describe, it, beforeAll, afterAll } from 'vitest';
import { Browser, BrowserContext, Page } from 'playwright';
import { BrowserSetup, PageManager, expect, webUiConfig } from '../support';

describe('My Tests', () => {
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let pages: PageManager;

  beforeAll(async () => {
    // Setup browser with HTTP Basic Auth
    const setup = await BrowserSetup.setup();
    browser = setup.browser;
    context = setup.context;
    page = setup.page;

    // Get all page objects
    pages = new PageManager(page);
  });

  afterAll(async () => {
    await BrowserSetup.teardown();
  });

  it('example test', async () => {
    await pages.homePage.visit();
    await pages.homePage.shouldShowWelcomeHeader();
  });
});
```

## Core Concepts

### 1. BrowserSetup (`utils/browser-setup.ts`)

Handles browser initialization with HTTP Basic Auth:
- Launches browser with headless mode
- Creates context with authentication credentials
- Creates page for tests

```typescript
const { browser, context, page } = await BrowserSetup.setup();
// ... run tests
await BrowserSetup.teardown();
```

### 2. PageManager (`utils/page-manager.ts`)

**Centralized place for all page objects**. When you create a new page, add it here:

```typescript
export class PageManager {
  public homePage: HomePage;
  public settingsPage: SettingsPage;  // Add new pages here

  constructor(page: Page) {
    this.homePage = new HomePage(page, webUiConfig);
    this.settingsPage = new SettingsPage(page, webUiConfig);
  }
}
```

Then access in tests:
```typescript
pages.homePage.visit();
pages.settingsPage.visit();
```

### 3. Configuration (`config/web-ui.config.ts`)

Centralized configuration for:
- Base URL
- Username/password
- Browser launch options
- Context options

Environment variables:
- `WEB_UI_URL` (default: http://192.168.1.101)
- `WEB_UI_USERNAME`
- `WEB_UI_PASSWORD` 

### 4. Page Objects (`pages/`)

Each page extends `BasePage` and contains:
- **Locators** (as getters)
- **Actions** (methods to interact with page)
- **Assertions** (methods to verify page state)

Example page structure:
```typescript
export class SettingsPage extends BasePage {
  // Locators
  get settingsHeader() {
    return this.page.locator('h1.settings');
  }

  // Actions
  async visit() {
    await this.goto('/settings.html');
  }

  // Assertions
  async shouldBeLoaded() {
    await this.assertUrlContains('/settings.html');
  }
}
```

## Adding New Pages

### Step 1: Create the Page Object

Create `support/pages/YourPage.page.ts`:

```typescript
import { Locator, expect } from 'playwright';
import { BasePage, BasePageConfig } from './Base.page';
import type { Page } from 'playwright';

export class SettingsPage extends BasePage {
  constructor(page: Page, config: BasePageConfig) {
    super(page, config);
  }

  // Add your locators, actions, and assertions
  get settingsHeader(): Locator {
    return this.page.locator('h1.settings');
  }

  async visit() {
    await this.goto('/settings.html');
  }

  async shouldBeLoaded() {
    await this.assertUrlContains('/settings.html');
  }
}
```

### Step 2: Add to PageManager

Edit `support/utils/page-manager.ts`:

```typescript
import { SettingsPage } from '../pages/Settings.page';

export class PageManager {
  public homePage: HomePage;
  public settingsPage: SettingsPage;  // ← Add this

  constructor(page: Page) {
    this.homePage = new HomePage(page, webUiConfig);
    this.settingsPage = new SettingsPage(page, webUiConfig);  // ← Add this
  }
}
```

### Step 3: Use in Tests

```typescript
it('should load settings page', async () => {
  await pages.settingsPage.visit();
  await pages.settingsPage.shouldBeLoaded();
});
```

That's it! No need to modify individual tests or beforeAll hooks.

## Why This Approach?

✅ **Centralized Setup** - All browser/page setup in one place
✅ **Easy to Extend** - Add new pages in PageManager only
✅ **DRY** - No repetitive setup code in each test file
✅ **Type-Safe** - Full TypeScript support with autocomplete
✅ **Simple Imports** - Import everything from `../support`

## Current Pages

- **BasePage**: Base class with HTTP Basic Auth support and common utilities
- **HomePage**: Main landing page (main.html) after authentication

## Authentication

**Login is completely automatic** - tests don't need to worry about it!

HTTP Basic Auth is handled automatically in `BrowserSetup`:
- No separate login page needed
- No login methods to call
- Credentials set at browser context level during setup
- All navigation automatically authenticated

Just call `visit()` on any page and you're logged in:

```typescript
// That's it - you're automatically logged in!
await pages.homePage.visit();

// No need to call login() or authenticate() - it's automatic!
await pages.homePage.shouldShowWelcomeHeader();
```

**How it works:**
1. `BrowserSetup.setup()` creates a browser context with HTTP Basic Auth credentials
2. All pages created from that context are automatically authenticated
3. When you call `visit()` or `goto()`, authentication happens transparently
4. Tests just navigate and interact - no login code needed!

## File Organization

```
support/
├── config/
│   └── web-ui.config.ts      # Configuration
├── pages/
│   ├── Base.page.ts             # Base class
│   └── Home.page.ts             # Home page
├── utils/
│   ├── browser-setup.ts         # Browser initialization
│   └── page-manager.ts          # Page object management
└── index.ts                     # Main exports
```

## Best Practices

1. **Always extend BasePage** for new pages
2. **Add new pages to PageManager** immediately
3. **Use descriptive method names** (actions start with verbs, assertions start with "should")
4. **Keep locators as getters** for lazy evaluation
5. **Group methods** into locators, actions, and assertions sections
6. **Import from support/index.ts** for consistency
