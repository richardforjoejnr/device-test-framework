import { defineConfig } from 'vitest/config';

/**
 * On-device integration tests (src/__tests__). They need the device: Docker, the host, the web UI.
 * Unit tests for the helpers themselves live in src/__unit__ and run anywhere: see vitest.unit.config.ts.
 */
export default defineConfig({
  test: {
    include: ['src/__tests__/**/*.{test,spec}.ts'],
    exclude: ['dist/**', 'node_modules/**'],

    // Screenshot evidence for the web UI tests: a folder per test and retry, end-of-test screenshots
    setupFiles: ['./src/__tests__/setup-screenshots.ts'],
    // Vitest's copies of annotated files (the screenshots attached to results), kept with the rest of the results
    attachmentsDir: './test-results/attachments',

    // Run tests sequentially (safer for integration tests that mutate device state)
    pool: 'forks',
    maxWorkers: 1,
    fileParallelism: false,

    // Longer timeout for integration tests
    testTimeout: 60000,
    hookTimeout: 30000,

    environment: 'node',
    globals: true,

    reporters: ['verbose', 'junit'],
    outputFile: {
      junit: './test-results/junit.xml',
    },

    // Retry failed tests (integration tests can be flaky); each retry gets its own screenshot folder
    retry: 2,
  },
});
