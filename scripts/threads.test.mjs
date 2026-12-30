// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { threadDump } from '../lib/threads.ts';

test('dumps the threads and one stack per process of the group only', () => {
  const stacks = [];
  const out = threadDump(42, (cmd, args) => {
    if (cmd === 'ps') return '  42  42  42 S do_wait editors\n  42  42  43 S futex_wait editors\n  42  50  50 S poll renderer\n   7   7   7 S poll other\n';
    stacks.push(args[args.indexOf('-p') + 1]);
    return 'backtrace';
  });
  assert.deepEqual(stacks, ['42', '50']);
  assert.match(out, /futex_wait/);
  assert.doesNotMatch(out, /other/);
});

test('says why there is nothing to show, and stops at the time budget', () => {
  assert.match(threadDump(42, () => 'ps: not found'), /ps: not found/);
  const out = threadDump(42, () => '42 42 42 S do_wait editors', 0);
  assert.match(out, /skipped, out of time/);
});
