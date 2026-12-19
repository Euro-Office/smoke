// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const config = fileURLToPath(new URL('fixtures/known-check/playwright.config.ts', import.meta.url));

function run(version) {
  const r = spawnSync(process.execPath, [cli, 'test', '--config', config], {
    encoding: 'utf8',
    env: { ...process.env, SMOKE_DISTRO: 'fedora:45', SMOKE_PACKAGE_VERSION: version },
  });
  const tests = JSON.parse(r.stdout).suites.flatMap((s) => s.specs).map((s) => ({ title: s.title, ...s.tests[0] }));
  const of = (title) => tests.find((t) => t.title.startsWith(title));
  const fixed = (t) => t.annotations.filter((a) => a.type === 'known issue fixed').map((a) => a.description);
  return { code: r.status, nginx: of('nginx'), order: of('the services'), fixed };
}

test('a known issue check that passes is a reminder, not a failure', () => {
  for (const version of ['9.3.9-0', '9.4.0-0~dev.5']) {
    const { code, nginx, order, fixed } = run(version);
    assert.equal(code, 0, version);
    assert.equal(nginx.status, 'expected', version);
    assert.match(fixed(nginx)[0], /^fedora-nginx passes with .*: set fixedIn or remove the entry/);
    // still broken: an expected failure, as before
    assert.deepEqual([order.expectedStatus, order.status, fixed(order)], ['failed', 'expected', []]);
  }
});
