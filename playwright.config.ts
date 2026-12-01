import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests for the app. Runs against `next dev` by default on a
 * dedicated port, with the backend mocked by e2e/mockServer.ts and by route interception in the specs,
 * so tests are deterministic and don't depend on the real backend's availability,
 * rate limits, or current bugs.
 */
// Ports can be moved with E2E_PORT (the app) and E2E_MOCK_PORT (the mock backend) when 3100/3101 are taken.
// A server that is already listening is NOT reused unless E2E_REUSE_SERVER=1: reusing whatever answers on the
// port once ran the whole suite against a different project's dev server and failed with a misleading page.
const APP_PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 3101);
const reuseExistingServer = process.env.E2E_REUSE_SERVER === '1';
// E2E_PROD=1 runs the suite against a production build (`next start` on the output of `next build`, built with the same NEXT_DIST_DIR and
// NEXT_PUBLIC_API_URL below) instead of `next dev`. Dev compiles every route the first time a test visits it, which is most of the suite's
// time on a CI runner; a built app has nothing to compile. CI uses it. Locally the default stays dev, which needs no build.
const prod = process.env.E2E_PROD === '1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Next dev recompiles route/font modules per worker. A bounded pool keeps the
  // suite deterministic on local Windows machines and avoids resource thrash.
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // On `next dev` a route is compiled the first time it is visited. On a slow machine with four workers hitting the
  // builder page at once that compile alone can take most of a minute, and the specs themselves wait up to 60s for the page: with
  // Playwright's default 30s per test the first builder test timed out before its own wait could finish. A genuine hang still fails.
  timeout: 90_000,
  // On GitHub each failed test is also written on the run itself, readable without opening the log.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: [
    {
      command: 'node e2e/mockServer.ts',
      url: `http://localhost:${MOCK_PORT}/api/public/mock-valid`,
      env: { E2E_MOCK_PORT: String(MOCK_PORT) },
      reuseExistingServer,
      timeout: 30000,
    },
    {
      // Launch Node directly so Playwright can terminate the server process tree
      // reliably on Windows after the tests finish.
      command: `node node_modules/next/dist/bin/next ${prod ? 'start' : 'dev'} -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}`,
      env: { NEXT_PUBLIC_API_URL: `http://localhost:${MOCK_PORT}`, NEXT_DIST_DIR: '.next-e2e', NEXT_E2E: '1' },
      reuseExistingServer,
      timeout: 60000,
    },
  ],
});
