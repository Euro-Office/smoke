// SPDX-FileCopyrightText: Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { buildImage } from '../lib/docker.ts';

/** buildImage with a docker that fails the first builds; returns the result and the Dockerfiles docker got. */
function build(failures) {
  const dir = mkdtempSync(join(tmpdir(), 'docker-build-'));
  const path = process.env.PATH;
  writeFileSync(join(dir, 'docker'), `#!/bin/sh\ncat >> '${dir}/builds'\n[ $(wc -l < '${dir}/builds') -gt ${failures} ]\n`);
  chmodSync(join(dir, 'docker'), 0o755);
  process.env.PATH = `${dir}${delimiter}${path}`;
  try {
    return [buildImage('smoke-test', 'FROM distro\n', [0, 0]), readFileSync(join(dir, 'builds'), 'utf8').trim().split('\n')];
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true });
  }
}

test('builds again when the registry drops the connection', () => {
  assert.deepEqual(build(0), [true, ['FROM distro']]);
  assert.deepEqual(build(2), [true, Array(3).fill('FROM distro')]);
});

test('gives up after three builds', () => {
  assert.deepEqual(build(9), [false, Array(3).fill('FROM distro')]);
});
