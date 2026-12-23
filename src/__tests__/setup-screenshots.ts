/**
 * Screenshot evidence for the web UI tests (a Vitest setupFile, see vitest.config.ts).
 *
 * Before each test (and each retry), names its screenshot folder and passes on its annotate, so screenshots taken
 * while it runs are attached to its result. After it, if a web UI page is still open and the test didn't take its
 * end screenshot (withScreenshots), takes "end-passed" or "end-failed". They go to
 * test-results/screenshots/<file>/<test>-<hash>/, which CI uploads with the test results. Tests that don't open a
 * browser get none.
 */

import { afterEach, beforeEach } from 'vitest';
import { Evidence } from '../support/utils/evidence';

beforeEach(({ task, annotate }) => {
  Evidence.startTest({
    file: task.file?.name,
    test: task.fullTestName ?? task.name,
    id: task.id,
    retry: task.result?.retryCount ?? 0,
    timeout: task.timeout,
    annotate,
  });
});

afterEach(async ({ task }) => {
  // Only the state: vitest keeps the errors of earlier attempts in result.errors, so a test that passes on a retry
  // still has them
  await Evidence.finishTest(task.result?.state === 'fail');
});
