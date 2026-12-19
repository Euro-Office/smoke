// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellOf, message, status } from './matrix.mjs';

test('maps the job names of documentserver.yml to badge cells', () => {
  assert.equal(cellOf('packages-amd64 (supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64');
  assert.equal(
    cellOf('packages-arm64 (candidate registry.suse.com/bci/bci-base:16.0) / smoke'),
    'package-registry.suse.com-bci-bci-base-16.0-arm64',
  );
  assert.equal(cellOf('nightly (cluster-docs amd64) / smoke'), 'image-cluster-docs-amd64');
  assert.equal(cellOf('helm-nightly / smoke'), 'helm-docs-amd64');
  assert.equal(cellOf('helm / smoke'), undefined);
  assert.equal(cellOf('release'), undefined);
});

test('rates a leg: clean, known issue, failing, or did not run', () => {
  assert.deepEqual(status('success', false), ['passing', 'brightgreen']);
  assert.deepEqual(status('success', true), ['known issue', 'yellow']);
  assert.deepEqual(status('failure', true), ['failing', 'red']);
  assert.deepEqual(status('timed_out'), ['failing', 'red']);
  assert.deepEqual(status('cancelled'), ['unknown', 'lightgrey']);
  assert.deepEqual(status(), ['unknown', 'lightgrey']);
});

test('labels the package badges of a run that tested the release', () => {
  assert.equal(message('package-ubuntu-24.04-amd64', 'known issue', 'release'), 'known issue (release)');
  assert.equal(message('package-ubuntu-24.04-amd64', 'passing', 'main'), 'passing');
  assert.equal(message('image-documentserver-amd64', 'passing', 'release'), 'passing');
  assert.equal(message('helm-docs-amd64', 'failing', 'release'), 'failing');

  const dir = mkdtempSync(join(tmpdir(), 'badges-'));
  const jobs = join(dir, 'jobs.jsonl');
  writeFileSync(
    jobs,
    [
      { name: 'packages-amd64 (supported ubuntu:24.04) / smoke', conclusion: 'success', known: true },
      { name: 'packages-arm64 (supported ubuntu:24.04) / smoke', conclusion: 'failure', known: false },
      { name: 'nightly (documentserver amd64) / smoke', conclusion: 'success', known: false },
    ]
      .map((j) => JSON.stringify(j))
      .join('\n'),
  );
  execFileSync('node', [fileURLToPath(new URL('matrix.mjs', import.meta.url)), 'badges', jobs, join(dir, 'out'), 'release']);
  const badge = (id) => JSON.parse(readFileSync(join(dir, 'out', `${id}.json`), 'utf8'));
  assert.deepEqual(badge('package-ubuntu-24.04-amd64'), { schemaVersion: 1, label: 'amd64', message: 'known issue (release)', color: 'yellow' });
  assert.equal(badge('package-ubuntu-24.04-arm64').message, 'failing (release)');
  assert.equal(badge('package-debian-12-amd64').message, 'unknown (release)');
  assert.equal(badge('image-documentserver-amd64').message, 'passing');
});
