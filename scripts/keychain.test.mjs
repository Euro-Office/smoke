// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { mkdtempSync, readlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { prepareKeychain } from '../lib/keychain.ts';

const home = () => mkdtempSync(join(tmpdir(), 'keychain-test-'));

test('by default makes a keychain inside the temp home and never touches the real one', () => {
  const dir = home();
  const calls = [];
  prepareKeychain(dir, '', (cmd, args, env) => {
    calls.push({ cmd, args, env });
    return { status: 0 };
  });
  assert.deepEqual(calls.map((c) => c.args[0]), ['create-keychain', 'set-keychain-settings', 'unlock-keychain', 'default-keychain']);
  for (const { cmd, args, env } of calls) {
    assert.equal(cmd, 'security');
    assert.equal(env.HOME, dir);
    assert.ok(args.some((a) => a.startsWith(join(dir, 'Library/Keychains/'))));
    assert.ok(!args.some((a) => a.startsWith(homedir())));
  }
});

test('SMOKE_KEYCHAINS is linked as Library/Keychains and security is not run', () => {
  const dir = home();
  prepareKeychain(dir, '/some/keychains', () => assert.fail('security must not run'));
  assert.equal(readlinkSync(join(dir, 'Library/Keychains')), '/some/keychains');
});

test('a failing security command throws', () => {
  assert.throws(() => prepareKeychain(home(), '', () => ({ status: 1, stderr: 'boom' })), /create-keychain exited 1: boom/);
});
