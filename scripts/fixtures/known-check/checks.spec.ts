import { expect, test } from '@playwright/test';
import { known, remindFixed } from '../../../lib/known-check';
import type { KnownIssue } from '../../../lib/known-issues';

// Run by scripts/known-check.test.mjs: two check entries, fixedIn from FIXED_IN,
// one whose bug is gone and one that still shows.
const entry = (check: string): KnownIssue => ({ id: check, issue: 'https://example.org/1', title: check, check, fixedIn: process.env.FIXED_IN || null });
const entries = [entry('gone'), entry('still')];
test.afterEach(remindFixed(entries));

test('gone', () => {
  known(entries);
  expect(1).toBe(1);
});

test('still', () => {
  known(entries);
  expect(1, 'still broken').toBe(2);
});
