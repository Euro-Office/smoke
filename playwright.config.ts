import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'checks',
  // the desktop target has its own config, playwright.desktop.config.ts
  testIgnore: /checks[\\/]desktop[\\/]/,
  globalSetup: './targets/setup.ts',
  // one target, one container: the checks share it, so run them one by one
  workers: 1,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  outputDir: 'reports/test-results',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'reports/junit.xml' }],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
  ],
});
