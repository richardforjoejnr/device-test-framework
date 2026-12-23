// @ts-check
/**
 * Mutation testing for the helpers' unit tests: Stryker changes the source (flips conditions, drops statements, ...)
 * and checks that some unit test fails each time. Surviving mutants show logic the tests don't really pin down.
 * Run: npm run test:mutation  (report: reports/mutation/mutation.html)
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.unit.config.ts' },
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  // The pure logic the unit tests cover; the device-facing wrappers are exercised by the on-device suite instead
  mutate: [
    'src/helpers/test-conditions.helper.ts',
    'src/helpers/redis.helper.ts',
    'src/helpers/log-parser.helper.ts:47-57',
    'src/support/utils/evidence.ts',
  ],
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  thresholds: { high: 85, low: 70, break: 80 },
  concurrency: 4,
};
