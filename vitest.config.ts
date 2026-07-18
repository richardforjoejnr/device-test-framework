import { defineConfig } from 'vitest/config';

const qaseMode = process.env.QASE_MODE || 'off'; // 'testops' to enable, 'off' to disable
const qaseEnabled = qaseMode === 'testops';

const reporters: any[] = ['verbose', 'junit'];

if (qaseEnabled) {
  const qaseToken = process.env.QASE_VITEST_TOKEN || process.env.QASE_TESTOPS_API_TOKEN;

  reporters.push([
    'vitest-qase-reporter',
    {
      mode: 'testops',
      debug: process.env.QASE_DEBUG === 'true',
      environment: process.env.QASE_ENVIRONMENT,
      captureLogs: process.env.QASE_CAPTURE_LOGS === 'true' || false,
      testops: {
        api: {
          token: qaseToken,
        },
        project: process.env.QASE_TESTOPS_PROJECT || 'PROJ',
        uploadAttachments: process.env.QASE_UPLOAD_ATTACHMENTS === 'true' || false,
        run: {
          id: process.env.QASE_TESTOPS_RUN_ID,
          title: process.env.QASE_TESTOPS_RUN_TITLE || 'Device Integration Tests',
          description: process.env.QASE_TESTOPS_RUN_DESCRIPTION || 'Automated integration tests for edge devices',
          complete: process.env.QASE_TESTOPS_RUN_COMPLETE === 'true' || true,
        },
      },
    },
  ]);
}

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
      include: ['src/helpers/**/*.ts', 'src/utils/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'src/types/**/*.ts'],
    },

    reporters,
    outputFile: {
      junit: './test-results/junit.xml',
    },

    // Retry failed tests (integration tests can be flaky)
    retry: 2,
  },
});
