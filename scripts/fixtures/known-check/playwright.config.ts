import { defineConfig } from '@playwright/test';

// outputDir: reports/ is ignored by git
export default defineConfig({ testDir: '.', reporter: 'json', outputDir: '../../../reports/known-check' });
