import { defineConfig } from '@playwright/test';

/**
 * The flow runs against the Expo web export, which is what ships. The API and the static
 * server are started by `e2e/scripts/run-local.cjs`; CI starts the same three pieces.
 *
 * One worker, no parallelism: every test signs in as the same seeded user and the numbers
 * it reads are the seeded ones, so two tests at once would race the fixture rather than
 * the code.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:12001',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
