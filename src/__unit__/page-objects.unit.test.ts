/**
 * The page objects against a real browser and a local page (no device): proves the Playwright wiring, including
 * the web-first URL assertion and AbortSignal support in goto. Skipped when Chromium isn't installed.
 */
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { existsSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { BasePage } from '../support/pages/Base.page';

const hasChromium = existsSync(chromium.executablePath());

describe.runIf(hasChromium)('BasePage in a real browser', () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  let base: BasePage;

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<script>setTimeout(() => history.pushState({}, '', '/done.html'), 300)</script>`);
      } else if (req.url === '/slow') {
        setTimeout(() => res.end('late'), 5000);
      } else {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<h1>Welcome</h1>');
      }
    }).listen(0);
    const { port } = server.address() as AddressInfo;
    browser = await chromium.launch();
    page = await browser.newPage();
    base = new BasePage(page, { baseUrl: `http://127.0.0.1:${port}` });
  }, 30_000);

  afterAll(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
  });

  it('assertUrlContains waits for a client-side URL change, and treats the fragment literally', async () => {
    await base.goto('/redirect');
    await base.assertUrlContains('/done.html');
    await expect(base.assertUrlContains('d.ne')).rejects.toThrow();
  }, 15_000);

  it('goto can be cancelled with an AbortSignal', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const started = Date.now();
    await expect(base.goto('/slow', { signal: controller.signal })).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(3000);
  }, 15_000);
});
