import { defineConfig, devices } from '@playwright/test';
import { TEST_PORT } from './e2e/start-portal.js';

/** Tests a separate copy of the portal in Google Chrome, exactly as a user sees it. */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/start-portal.ts',
  // The tests follow one story in one database, so they run one after another.
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${TEST_PORT}`,
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    // Screenshots and recordings would copy patient data, so they stay off.
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
});
