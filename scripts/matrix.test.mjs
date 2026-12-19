// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellOf, desktops, message, status } from './matrix.mjs';

test('maps the job names of documentserver.yml to badge cells', () => {
  assert.equal(cellOf('packages-amd64 (supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64');
  assert.equal(
    cellOf('packages-arm64 (candidate registry.suse.com/bci/bci-base:16.0) / smoke'),
    'package-registry.suse.com-bci-bci-base-16.0-arm64',
  );
  assert.equal(cellOf('nightly (cluster-docs amd64) / smoke'), 'image-cluster-docs-amd64');
  assert.equal(cellOf('helm-nightly / smoke'), 'helm-docs-amd64');
  assert.equal(cellOf('helm / smoke'), undefined);
  assert.equal(cellOf('desktop / desktop (windows amd64)'), 'desktop-windows-amd64');
  assert.equal(cellOf('desktop / desktop (linux arm64)'), 'desktop-linux-arm64');
  assert.equal(cellOf('desktop (linux arm64)'), undefined);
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

test('the desktop cells are the legs of desktopeditors.yml', () => {
  const workflow = readFileSync(new URL('../.github/workflows/desktopeditors.yml', import.meta.url), 'utf8');
  const legs = [...workflow.matchAll(/platform: (\w+), arch: (\w+)/g)].map((m) => `${m[1]} ${m[2]}`).sort();
  assert.deepEqual(legs, desktops.flatMap(({ os, arches }) => arches.map((a) => `${os} ${a}`)).sort());
});

test('desktop badges: only the desktop cells, each labelled by its own source', () => {
  const dir = mkdtempSync(join(tmpdir(), 'badges-'));
  const jobs = join(dir, 'jobs.jsonl');
  writeFileSync(
    jobs,
    [
      { name: 'desktop / desktop (windows amd64)', conclusion: 'success', known: true, source: 'main' },
      { name: 'desktop / desktop (linux arm64)', conclusion: 'success', known: true, source: 'release' },
      { name: 'desktop / desktop (macos arm64)', conclusion: 'failure', known: false, source: 'release' },
    ]
      .map((j) => JSON.stringify(j))
      .join('\n'),
  );
  const script = fileURLToPath(new URL('matrix.mjs', import.meta.url));
  execFileSync('node', [script, 'desktop-badges', jobs, join(dir, 'desktop')]);
  const badge = (sub, id) => JSON.parse(readFileSync(join(dir, sub, `${id}.json`), 'utf8'));
  assert.deepEqual(readdirSync(join(dir, 'desktop')).sort(), [
    'desktop-linux-amd64.json',
    'desktop-linux-arm64.json',
    'desktop-macos-arm64.json',
    'desktop-windows-amd64.json',
    'desktop-windows-arm64.json',
  ]);
  assert.equal(badge('desktop', 'desktop-windows-amd64').message, 'known issue');
  assert.equal(badge('desktop', 'desktop-linux-arm64').message, 'known issue (release)');
  assert.equal(badge('desktop', 'desktop-macos-arm64').message, 'failing (release)');
  assert.equal(badge('desktop', 'desktop-windows-arm64').message, 'unknown');
  // the DocumentServer run leaves the desktop cells alone
  execFileSync('node', [script, 'badges', jobs, join(dir, 'server'), 'main']);
  assert.ok(!readdirSync(join(dir, 'server')).some((f) => f.startsWith('desktop-')));
});
