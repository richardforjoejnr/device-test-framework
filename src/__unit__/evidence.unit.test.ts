import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page } from 'playwright';
import { Evidence, withScreenshots } from '../support/utils/evidence';

/** A Page that writes an empty file where screenshot() is asked to */
const fakePage = (opts: { closed?: boolean; fail?: boolean } = {}) =>
  ({
    isClosed: () => opts.closed ?? false,
    url: () => 'http://device.local/',
    screenshot: vi.fn(async ({ path: file }: { path: string }) => {
      if (opts.fail) throw new Error('Target closed\nmore detail');
      writeFileSync(file, '');
    }),
  }) as unknown as Page & { screenshot: ReturnType<typeof vi.fn> };

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'evidence-'));
  vi.stubEnv('WEB_UI_SCREENSHOT_DIR', root);
  vi.stubEnv('WEB_UI_SCREENSHOTS', '');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  await Evidence.finishTest(false);
  Evidence.activePage = undefined;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const start = (extra: Partial<Parameters<typeof Evidence.startTest>[0]> = {}) =>
  Evidence.startTest({ file: 'src/__tests__/web-ui.test.ts', test: 'Web UI > logs in', id: 'abc', ...extra });

describe('Evidence', () => {
  it('numbers screenshots per test, in a folder named after the file and test', async () => {
    start();
    const page = fakePage();
    const first = await Evidence.screenshot(page, 'Home page!');
    const second = await Evidence.screenshot(page, 'settings');

    expect(path.relative(root, first!)).toMatch(/^src\/__tests__\/web-ui\/Web-UI-logs-in-[0-9a-f]{8}\/01-Home-page\.png$/);
    expect(path.basename(second!)).toBe('02-settings.png');
  });

  it('gives each retry its own folder', async () => {
    start({ retry: 1 });
    const file = await Evidence.screenshot(fakePage(), 'x');
    expect(path.dirname(file!)).toMatch(/-retry1$/);
  });

  it('keeps tests with alike names apart', async () => {
    start({ id: 'one' });
    const a = await Evidence.screenshot(fakePage(), 'x');
    start({ id: 'two' });
    const b = await Evidence.screenshot(fakePage(), 'x');
    expect(path.dirname(a!)).not.toBe(path.dirname(b!));
  });

  it('never overwrites an existing file', async () => {
    start();
    const first = await Evidence.screenshot(fakePage(), 'x');
    start();
    const again = await Evidence.screenshot(fakePage(), 'x');
    expect(path.basename(again!)).toBe('02-x.png');
    expect(existsSync(first!)).toBe(true);
  });

  it('attaches screenshots taken during the test through annotate', async () => {
    const annotate = vi.fn(async () => undefined);
    start({ annotate });
    const file = await Evidence.screenshot(fakePage(), 'x');
    expect(annotate).toHaveBeenCalledWith('Screenshot: 01-x.png', 'screenshot', { path: file, contentType: 'image/png' });
  });

  it('never fails the test: closed page, screenshot error, annotate error, or turned off', async () => {
    start({ annotate: vi.fn(async () => Promise.reject(new Error('nope'))) });
    expect(await Evidence.screenshot(fakePage({ closed: true }), 'x')).toBeUndefined();
    expect(await Evidence.screenshot(fakePage({ fail: true }), 'x')).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith('Screenshot "x" not taken: Target closed');
    expect(await Evidence.screenshot(fakePage(), 'x')).toBeDefined();
    expect(await Evidence.screenshot(undefined, 'x')).toBeUndefined();

    vi.stubEnv('WEB_UI_SCREENSHOTS', 'OFF');
    expect(Evidence.enabled).toBe(false);
    expect(await Evidence.screenshot(fakePage(), 'x')).toBeUndefined();
  });

  it('skips a screenshot when the test has too little time left', async () => {
    start({ timeout: 1500 });
    const page = fakePage();
    expect(await Evidence.screenshot(page, 'x')).toBeUndefined();
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('gives the screenshot only the time the test has left', async () => {
    start({ timeout: 10_000 });
    const page = fakePage();
    await Evidence.screenshot(page, 'x');
    const { timeout } = page.screenshot.mock.calls[0][0];
    expect(timeout).toBeGreaterThan(7000);
    expect(timeout).toBeLessThanOrEqual(8000);
  });

  it('finishTest takes the end screenshot when the test did not', async () => {
    start();
    const page = fakePage();
    Evidence.activePage = page;
    await Evidence.finishTest(true);
    expect(page.screenshot.mock.calls[0][0].path).toMatch(/01-end-failed\.png$/);
  });

  it('withScreenshots takes end-passed / end-failed inside the test, and finishTest does not repeat it', async () => {
    start({ annotate: vi.fn(async () => undefined) });
    const page = fakePage();
    Evidence.activePage = page;
    await withScreenshots(async () => 'done')({ task: { timeout: 60_000 } });
    await Evidence.finishTest(false);
    expect(page.screenshot).toHaveBeenCalledTimes(1);
    expect(page.screenshot.mock.calls[0][0].path).toMatch(/01-end-passed\.png$/);

    start({ id: 'other' });
    await expect(withScreenshots(async () => Promise.reject(new Error('boom')))({})).rejects.toThrow('boom');
    expect(page.screenshot.mock.calls[1][0].path).toMatch(/01-end-failed\.png$/);
  });

  it('does not let a timed-out test write into the next attempt', async () => {
    start();
    const page = fakePage();
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const late = withScreenshots(async () => {
      await gate;
      return Evidence.screenshot(page, 'late');
    })({});
    start({ retry: 1 });
    release();
    expect(await late).toBeUndefined();
    expect(page.screenshot).not.toHaveBeenCalled();
  });
});

describe('Evidence naming and deadlines', () => {
  it('turns labels and paths into safe names', async () => {
    Evidence.startTest({ file: 'src//__tests__\\nested/a.test.ts', test: '--Odd: name?--', id: 'n' });
    const file = await Evidence.screenshot(fakePage(), '--Saved: OK!--');
    const rel = path.relative(root, file!);
    expect(rel).toMatch(/^src\/__tests__\/nested\/a\/Odd-name-[0-9a-f]{8}\/01-Saved-OK\.png$/);
  });

  it('keeps the .test.ts suffix only off file names, not out of the middle', async () => {
    Evidence.startTest({ file: 'my.test.tsx.test.ts', test: 't', id: 'm' });
    const file = await Evidence.screenshot(fakePage(), 'x');
    expect(path.relative(root, file!).split(path.sep)[0]).toBe('my.test.tsx');
  });

  it.each([0, -1, Infinity, undefined])('a timeout of %s means no deadline', async timeout => {
    start({ timeout });
    const page = fakePage();
    await Evidence.screenshot(page, 'x');
    expect(page.screenshot.mock.calls[0][0].timeout).toBe(15_000);
  });

  it('withScreenshots without a timeout keeps the deadline the test started with', async () => {
    start({ timeout: 1500 });
    const page = fakePage();
    Evidence.activePage = page;
    await withScreenshots(async () => undefined)({});
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('withScreenshots with no page open takes nothing, and finishTest takes nothing either', async () => {
    start();
    await withScreenshots(async () => undefined)({ task: { timeout: 60_000 } });
    await Evidence.finishTest(false);
    expect(existsSync(path.join(root, 'src'))).toBe(false);
  });

  it('logs where a screenshot went, and why one was not attached', async () => {
    start({ annotate: vi.fn(async () => Promise.reject(new Error('closed\ndetail'))) });
    await Evidence.screenshot(fakePage(), 'x');
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/^Screenshot: .*01-x\.png \(http:\/\/device\.local\/\)$/));
    expect(console.warn).toHaveBeenCalledWith('Screenshot 01-x.png not attached to the test result: closed');
  });

  it('after finishTest, screenshots go to outside-a-test, not the finished test', async () => {
    start();
    await Evidence.finishTest(false);
    const file = await Evidence.screenshot(fakePage(), 'x');
    expect(path.relative(root, file!)).toBe(path.join('outside-a-test', '01-x.png'));
  });
});

describe('Evidence format', () => {
  it('saves lossy WebP when asked, and attaches it with the right type', async () => {
    vi.stubEnv('WEB_UI_SCREENSHOT_FORMAT', 'WebP');
    vi.stubEnv('WEB_UI_SCREENSHOT_QUALITY', '55');
    const annotate = vi.fn(async () => undefined);
    start({ annotate });
    const page = fakePage();
    const file = await Evidence.screenshot(page, 'x');
    expect(file).toMatch(/01-x\.webp$/);
    expect(page.screenshot.mock.calls[0][0]).toMatchObject({ type: 'webp', quality: 55 });
    expect(annotate).toHaveBeenCalledWith('Screenshot: 01-x.webp', 'screenshot', { path: file, contentType: 'image/webp' });
  });

  it('defaults to PNG at quality 80 for WebP without a quality', async () => {
    expect(Evidence.format).toBe('png');
    vi.stubEnv('WEB_UI_SCREENSHOT_FORMAT', 'webp');
    start();
    const page = fakePage();
    await Evidence.screenshot(page, 'x');
    expect(page.screenshot.mock.calls[0][0].quality).toBe(80);
  });

  it('passes no type or quality for PNG', async () => {
    start();
    const page = fakePage();
    await Evidence.screenshot(page, 'x');
    expect(page.screenshot.mock.calls[0][0]).not.toHaveProperty('type');
    expect(page.screenshot.mock.calls[0][0]).not.toHaveProperty('quality');
  });
});
