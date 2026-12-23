import { defineConfig } from 'vitest/config';

/**
 * Unit tests for the framework's helpers: no device, Docker or browser needed. Run on every PR (checks.yml) and
 * by Stryker for mutation testing (stryker.config.mjs).
 */
export default defineConfig({
  test: {
    include: ['src/__unit__/**/*.unit.test.ts'],
    environment: 'node',
    restoreMocks: true,
    unstubEnvs: true,
    reporters: ['default', 'junit'],
    outputFile: { junit: './test-results/unit-junit.xml' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: [
        'src/helpers/test-conditions.helper.ts',
        'src/helpers/redis.helper.ts',
        'src/helpers/log-parser.helper.ts',
        'src/support/utils/evidence.ts',
      ],
    },
  },
});
