import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3120',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'node server.js',
    url: 'http://localhost:3120/api/sport-types',
    reuseExistingServer: false,
    timeout: 15000,
    env: {
      PORT: '3120',
      SPORT_CLOUD_DB: ':memory:',
    },
  },
});
