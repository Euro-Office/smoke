// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const config = fileURLToPath(new URL('fixtures/known-check/playwright.config.ts', import.meta.url));

/** Runs the fixture checks "gone" (passes) and "still" (fails) for a package version. */
function run(version, fixedIn = '') {
  const r = spawnSync(process.execPath, [cli, 'test', '--config', config], {
    encoding: 'utf8',
    env: { ...process.env, SMOKE_DISTRO: 'fedora:45', SMOKE_PACKAGE_VERSION: version, FIXED_IN: fixedIn },
  });
  const tests = Object.fromEntries(JSON.parse(r.stdout).suites.flatMap((s) => s.specs).map((s) => [s.title, s.tests[0]]));
  const leg = (t) => [t.expectedStatus, t.status, t.annotations.filter((a) => a.type === 'known issue fixed').length];
  return { code: r.status, gone: leg(tests.gone), still: leg(tests.still) };
}

test('before fixedIn: a check that passes is a reminder, one that fails an expected failure', () => {
  for (const [version, fixedIn] of [['9.3.9-0', ''], ['9.4.0-0~dev.5', ''], ['9.3.9-0', '9.3.10']]) {
    assert.deepEqual(run(version, fixedIn), { code: 0, gone: ['passed', 'expected', 1], still: ['failed', 'expected', 0] }, version);
  }
});

test('from fixedIn: a plain check, with a reminder on releases only', () => {
  assert.deepEqual(run('9.3.10-0', '9.3.10'), { code: 1, gone: ['passed', 'expected', 1], still: ['passed', 'unexpected', 0] });
  assert.deepEqual(run('9.4.0-0~dev.5', '9.3.10'), { code: 1, gone: ['passed', 'expected', 0], still: ['passed', 'unexpected', 0] });
});
