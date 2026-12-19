import { expect, test } from '@playwright/test';
import { known, remindFixed } from '../../../lib/known-check';

// Run by scripts/known-check.test.mjs: the titles of two check entries of
// known-issues.json, one whose bug is gone and one that still shows.
test.afterEach(remindFixed);

test('nginx serves the server without manual edits', () => {
  known();
  expect(1).toBe(1);
});

test('the services start after the database, broker and redis', () => {
  known();
  expect(1, 'still broken').toBe(2);
});
