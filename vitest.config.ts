import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only include source files, not compiled output
    include: ['src/**/*.{test,spec}.{js,ts}'],
    exclude: ['dist/**', 'node_modules/**'],

    // Run tests sequentially (safer for integration tests that mutate device state)
    pool: 'forks',
    maxWorkers: 1,
    fileParallelism: false,

    // Longer timeout for integration tests
    testTimeout: 60000,
    hookTimeout: 30000,

    // Test environment
    environment: 'node',

    // Globals
    globals: true,

    // Coverage
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      include: ['src/helpers/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'src/types/**/*.ts'],
    },

    reporters: ['verbose', 'junit'],
    outputFile: {
      junit: './test-results/junit.xml',
    },

    // Retry failed tests (integration tests can be flaky)
    retry: 2,
  },
});
