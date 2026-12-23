/**
 * Screenshots of the web UI, kept as evidence of what a test saw.
 *
 * Files go to WEB_UI_SCREENSHOT_DIR, default ./test-results/screenshots (relative to where the tests run), which the
 * CI workflow uploads with the rest of test-results/. Layout: <test file path>/<full test name>-<id hash>[-retryN]/
 * <NN>-<label>.png, numbered in the order they were taken. The hash of the test's id keeps two tests apart when their
 * names or file names are alike; an existing file is never overwritten.
 *
 * Each screenshot taken while the test is running is also attached to the test's result through Vitest's
 * context.annotate, so reporters that show attachments (the HTML/UI reporter, or a test-management reporter) pick it
 * up. Vitest only accepts attachments while the test runs, so the end-of-test screenshot is attached only for tests
 * wrapped in withScreenshots().
 *
 * WEB_UI_SCREENSHOT_FORMAT=webp saves lossy WebP (quality WEB_UI_SCREENSHOT_QUALITY, default 80) instead of PNG,
 * typically a fraction of the size, which matters for long runs uploaded as CI artifacts.
 *
 * Set WEB_UI_SCREENSHOTS=off to turn them off. Taking a screenshot never fails a test: if it can't be taken (the
 * device is rebooting, the page is closed), it logs a warning and returns undefined. A screenshot taken while the
 * test runs counts against its timeout, so it gets only the time the test has left (less a margin), and is skipped
 * when that is too short.
 *
 * Wiring: src/__tests__/setup-screenshots.ts (a Vitest setupFile) calls startTest / finishTest around every test,
 * and PageManager registers its page as activePage.
 */

import { AsyncLocalStorage } from 'async_hooks';
import { createHash } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import type { Page } from 'playwright';

const SCREENSHOT_TIMEOUT_MS = 15_000;
/** Left over after a screenshot taken during the test, for attaching it and for the test to finish */
const DEADLINE_MARGIN_MS = 2_000;
/** Below this, a screenshot taken during the test is skipped rather than risk the test's timeout */
const MIN_SCREENSHOT_MS = 1_000;

/** Vitest's context.annotate(message, type, attachment) */
type Annotate = (message: string, type?: string, attachment?: { path?: string; contentType?: string }) => Promise<unknown>;

/** One attempt at a test (a retry is a new attempt): where its screenshots go, and how long it has left */
interface Attempt {
  dir: string;
  count: number;
  annotate?: Annotate;
  endTaken: boolean;
  /** When the test function times out (Date.now() ms); undefined outside the test function */
  deadline?: number;
}

const slug = (s: string, max = 80) =>
  s
    .replace(/\.test\.ts$/, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max) || 'unnamed';

const shortHash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 8);

const deadlineIn = (timeout: number | undefined) =>
  timeout !== undefined && timeout > 0 && Number.isFinite(timeout) ? Date.now() + timeout : undefined;

const outsideATest = (): Attempt => ({ dir: 'outside-a-test', count: 0, endTaken: false });

const firstLine = (error: unknown) => (error instanceof Error ? error.message.split('\n')[0] : String(error));

export class Evidence {
  /** The web UI page open now (set by PageManager), for the end-of-test screenshot */
  static activePage: Page | undefined;

  /** The attempt running now; replaced when the next test (or retry) starts */
  private static current: Attempt = outsideATest();
  /** The attempt a withScreenshots test function belongs to, so one that timed out can't write into the next */
  private static readonly running = new AsyncLocalStorage<Attempt>();

  static get enabled(): boolean {
    return (process.env.WEB_UI_SCREENSHOTS ?? '').toLowerCase() !== 'off';
  }

  /** png (default) or webp */
  static get format(): 'png' | 'webp' {
    return (process.env.WEB_UI_SCREENSHOT_FORMAT ?? '').toLowerCase() === 'webp' ? 'webp' : 'png';
  }

  static get rootDir(): string {
    return path.resolve(process.env.WEB_UI_SCREENSHOT_DIR || path.join('test-results', 'screenshots'));
  }

  /**
   * A test is starting (called from the tests' setup file): name its screenshot folder, and keep its annotate so
   * screenshots taken while it runs are attached to its result.
   * @param file - the test file's path relative to the project root (task.file.name)
   * @param test - the test's full name, describe blocks included (task.fullTestName)
   * @param id - the test's id (task.id), unique in the run; its hash keeps alike names apart
   * @param timeout - the test's timeout in ms (task.timeout), so screenshots don't push it past it
   */
  static startTest({
    file,
    test,
    id,
    retry = 0,
    timeout,
    annotate,
  }: {
    file?: string;
    test: string;
    id?: string;
    retry?: number;
    timeout?: number;
    annotate?: Annotate;
  }): void {
    const fileDir = path.join(...(file || 'unknown-file').split(/[\\/]+/).filter(Boolean).map((part) => slug(part)));
    const testDir = `${slug(test)}-${shortHash(id ?? `${file} > ${test}`)}${retry > 0 ? `-retry${retry}` : ''}`;
    this.current = { dir: path.join(fileDir, testDir), count: 0, annotate, endTaken: false, deadline: deadlineIn(timeout) };
  }

  /**
   * A test has finished (called from the setup file's afterEach): if a web UI page is still open and the test
   * didn't take its end screenshot (withScreenshots), take it now. It's too late to attach it to the result, and the
   * test's timeout no longer applies (the hook has its own).
   */
  static async finishTest(failed: boolean): Promise<void> {
    const attempt = this.current;
    // No longer current before the await below: a timed-out test function that finishes meanwhile must not add
    // its own end screenshot (e.g. end-passed to a test that failed)
    this.current = outsideATest();
    attempt.annotate = undefined;
    attempt.deadline = undefined;
    if (!attempt.endTaken && this.activePage) await this.take(attempt, this.activePage, failed ? 'end-failed' : 'end-passed');
  }

  /** Save a full-page screenshot of the page; returns its path, or undefined if it wasn't taken */
  static async screenshot(page: Page | undefined, label: string): Promise<string | undefined> {
    const own = this.running.getStore();
    if (own && own !== this.current) {
      console.warn(`Screenshot "${label}" not taken: its test attempt has already ended (timed out or retried)`);
      return undefined;
    }
    return this.take(this.current, page, label);
  }

  /** Run a test function as the current attempt, with its end screenshot (see withScreenshots) */
  static async runWithEndScreenshot<T>(timeout: number | undefined, fn: () => T | Promise<T>): Promise<T> {
    const attempt = this.current;
    // The test function's own timeout starts now, after the beforeEach hooks
    attempt.deadline = deadlineIn(timeout) ?? attempt.deadline;
    return this.running.run(attempt, async () => {
      let result: T;
      try {
        result = await fn();
      } catch (error) {
        await this.endOfTest(attempt, true);
        throw error;
      }
      await this.endOfTest(attempt, false);
      return result;
    });
  }

  /** The end-of-test screenshot, taken while the test still runs so it can be attached to the result */
  private static async endOfTest(attempt: Attempt, failed: boolean): Promise<void> {
    // An attempt that timed out and finished late: its test is over, and the next attempt has its own screenshots
    if (attempt !== this.current || !this.activePage) return;
    // If there's no time left for it, leave it to finishTest (after the test, not attached)
    if (await this.take(attempt, this.activePage, failed ? 'end-failed' : 'end-passed')) attempt.endTaken = true;
  }

  private static async take(attempt: Attempt, page: Page | undefined, label: string): Promise<string | undefined> {
    if (!this.enabled || !page || page.isClosed()) return undefined;

    let timeout = SCREENSHOT_TIMEOUT_MS;
    if (attempt.deadline !== undefined) {
      timeout = Math.min(timeout, attempt.deadline - Date.now() - DEADLINE_MARGIN_MS);
      if (timeout < MIN_SCREENSHOT_MS) {
        console.warn(`Screenshot "${label}" not taken: the test has too little time left before its timeout`);
        return undefined;
      }
    }

    const format = this.format;
    const dir = path.join(this.rootDir, attempt.dir);
    let name: string;
    let file: string;
    do {
      attempt.count += 1;
      name = `${String(attempt.count).padStart(2, '0')}-${slug(label, 60)}.${format}`;
      file = path.join(dir, name);
    } while (existsSync(file));

    try {
      mkdirSync(dir, { recursive: true });
      await page.screenshot({
        path: file,
        fullPage: true,
        timeout,
        ...(format === 'webp' ? { type: 'webp' as const, quality: Number(process.env.WEB_UI_SCREENSHOT_QUALITY) || 80 } : {}),
      });
      console.log(`Screenshot: ${path.relative(process.cwd(), file)} (${page.url()})`);
    } catch (error) {
      console.warn(`Screenshot "${label}" not taken: ${firstLine(error)}`);
      return undefined;
    }
    if (attempt.annotate) {
      try {
        await attempt.annotate(`Screenshot: ${name}`, 'screenshot', { path: file, contentType: `image/${format}` });
      } catch (error) {
        console.warn(`Screenshot ${name} not attached to the test result: ${firstLine(error)}`);
      }
    }
    return file;
  }
}

/**
 * Wrap a test's function so it ends with a screenshot of the web UI page, "end-passed" or "end-failed", taken before
 * the test finishes so it can be attached to its result. It gets only the time the test has left; if that's too
 * little, the setup file's afterEach takes it instead (not attached).
 *   it(name, withScreenshots(async () => { ... }))
 */
export function withScreenshots<C>(fn: (context: C) => unknown): (context: C) => Promise<unknown> {
  return (context: C) => {
    const timeout = (context as { task?: { timeout?: number } } | undefined)?.task?.timeout;
    return Evidence.runWithEndScreenshot(timeout, () => fn(context));
  };
}
