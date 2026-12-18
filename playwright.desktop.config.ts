import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The desktop target: installs the app for this OS, checks/desktop only
export default defineConfig({
  ...base,
  testDir: 'checks/desktop',
  testIgnore: undefined,
  globalSetup: './targets/desktop.ts',
  timeout: 120_000,
});
