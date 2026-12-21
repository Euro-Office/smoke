// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellOf, desktops, from, human, stableLine, status, words } from './matrix.mjs';

test('maps the job names of documentserver.yml and desktop-daily.yml to badge cells', () => {
  assert.equal(cellOf('packages-amd64 (main supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64-main');
  assert.equal(cellOf('packages-amd64 (stable supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64-stable');
  assert.equal(
    cellOf('packages-arm64 (main candidate registry.suse.com/bci/bci-base:16.0) / smoke'),
    'package-registry.suse.com-bci-bci-base-16.0-arm64-main',
  );
  assert.equal(cellOf('packages-amd64 (50411318735 supported ubuntu:24.04) / smoke'), undefined);
  assert.equal(cellOf('packages-amd64 (release supported ubuntu:24.04) / smoke'), undefined);
  assert.equal(cellOf('nightly (cluster-docs amd64) / smoke'), 'image-cluster-docs-amd64-main');
  assert.equal(cellOf('image (arm64) / smoke'), 'image-documentserver-arm64-stable');
  assert.equal(cellOf('cluster-docs / smoke'), 'image-cluster-docs-amd64-stable');
  assert.equal(cellOf('helm-nightly / smoke'), 'helm-docs-amd64-main');
  assert.equal(cellOf('helm / smoke'), 'helm-docs-amd64-stable');
  assert.equal(cellOf('package / smoke'), undefined);
  assert.equal(cellOf('desktop / desktop (windows amd64)'), 'desktop-windows-amd64-main');
  assert.equal(cellOf('stable / desktop (linux arm64)'), 'desktop-linux-arm64-stable');
  assert.equal(cellOf('stable / desktop (linux-rpm amd64)'), 'desktop-linux-rpm-amd64-stable');
  assert.equal(cellOf('desktop (linux arm64)'), undefined);
  assert.equal(cellOf('release'), undefined);
});

test('names the distros for people', () => {
  assert.equal(human('ubuntu:24.04'), 'Ubuntu 24.04');
  assert.equal(human('rockylinux/rockylinux:10'), 'Rocky 10');
  assert.equal(human('registry.suse.com/bci/bci-base:16.0'), 'SLES BCI 16.0');
  assert.equal(human('archlinux:latest'), 'archlinux:latest');
});

test('the README has a main and a stable column, candidates marked in the packages table', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.equal(readme.split(`| main | ${stableLine} |`).length - 1, 3);
  assert.match(readme, /\| Rocky 10 · candidate \| \[!\[package-rockylinux-rockylinux-10-amd64-main\]/);
  assert.match(readme, /-arm64-main\.json\)\]\([^)]+\) \| \[!\[package-ubuntu-24\.04-amd64-stable\]/);
});

test('rates a leg: clean, known issue, failing, or did not run', () => {
  assert.deepEqual(status('success', false), [words.ok, 'brightgreen']);
  assert.deepEqual(status('success', true), [words.known, 'yellow']);
  assert.deepEqual(status('failure', true), [words.failed, 'red']);
  assert.deepEqual(status('timed_out'), [words.failed, 'red']);
  assert.deepEqual(status('cancelled'), [words.skip, 'lightgrey']);
  assert.deepEqual(status(), [words.skip, 'lightgrey']);
  // measured on shields.io: a change needs a new measurement, see words in matrix.mjs
  const padded = Object.values(words).map((w) => w.replace(/^(\u2800*)(\w+)(\u2800*)$/, (_, l, word, r) => `${l.length} ${word} ${r.length}`));
  assert.deepEqual(padded, ['3 ok 3', '1 failed 3', '1 known 2', '2 skip 3']);
});

test('says what a cell tested when the column does not', () => {
  assert.equal(from('package-ubuntu-24.04-amd64-main', 'release', 'v9.3.10'), 'release');
  assert.equal(from('package-ubuntu-24.04-amd64-main', 'main', 'v9.3.10'), '');
  assert.equal(from('desktop-linux-amd64-main', 'release', 'v9.3.10'), 'release');
  assert.equal(from('image-documentserver-amd64-main', 'release', 'v9.3.10'), '');
  assert.equal(from('package-ubuntu-24.04-amd64-stable', 'stable', 'v9.3.10'), 'stable');
  assert.equal(from('package-ubuntu-24.04-amd64-stable', 'release', 'v9.3.10'), '9.3.10');
  assert.equal(from('helm-docs-amd64-stable', 'stable', 'v9.3.10'), '9.3.10');

  const dir = mkdtempSync(join(tmpdir(), 'badges-'));
  const jobs = join(dir, 'jobs.jsonl');
  writeFileSync(
    jobs,
    [
      { name: 'packages-amd64 (main supported ubuntu:24.04) / smoke', conclusion: 'success', known: true },
      { name: 'packages-arm64 (main supported ubuntu:24.04) / smoke', conclusion: 'failure', known: false },
      { name: 'packages-amd64 (stable supported ubuntu:24.04) / smoke', conclusion: 'success', known: false },
      { name: 'nightly (documentserver amd64) / smoke', conclusion: 'success', known: false },
      { name: 'image (amd64) / smoke', conclusion: 'success', known: false },
    ]
      .map((j) => JSON.stringify(j))
      .join('\n'),
  );
  const script = fileURLToPath(new URL('matrix.mjs', import.meta.url));
  const summary = join(dir, 'summary.md');
  const out = execFileSync('node', [script, 'badges', jobs, join(dir, 'out'), 'release', 'stable', 'v9.3.10'], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
  });
  assert.equal(out, '');
  const tested = readFileSync(summary, 'utf8');
  assert.match(tested, /\| package-ubuntu-24\.04-amd64-main \| release \|/);
  assert.match(tested, /\| package-ubuntu-24\.04-amd64-stable \| stable \|/);
  assert.match(tested, /\| image-documentserver-amd64-stable \| 9\.3\.10 \|/);
  assert.doesNotMatch(tested, /helm-docs-amd64-stable/, 'a cell that did not run tested nothing');
  assert.doesNotMatch(tested, /image-documentserver-amd64-main/);
  const badge = (id) => JSON.parse(readFileSync(join(dir, 'out', `${id}.json`), 'utf8'));
  assert.deepEqual(badge('package-ubuntu-24.04-amd64-main'), { schemaVersion: 1, label: 'amd64', message: words.known, color: 'yellow' });
  assert.equal(badge('package-ubuntu-24.04-arm64-main').message, words.failed);
  assert.equal(badge('package-debian-12-amd64-main').message, words.skip);
  assert.deepEqual(badge('package-ubuntu-24.04-amd64-stable'), { schemaVersion: 1, label: 'amd64', message: words.ok, color: 'brightgreen' });
  assert.equal(badge('image-documentserver-amd64-main').message, words.ok);
  assert.equal(badge('helm-docs-amd64-stable').message, words.skip);

  const releaseSummary = join(dir, 'release.md');
  execFileSync('node', [script, 'badges', jobs, join(dir, 'release'), 'main', 'release', 'v9.3.10'], { env: { ...process.env, GITHUB_STEP_SUMMARY: releaseSummary } });
  assert.match(readFileSync(releaseSummary, 'utf8'), /\| package-ubuntu-24\.04-amd64-stable \| 9\.3\.10 \|/);
  assert.doesNotMatch(readFileSync(releaseSummary, 'utf8'), /amd64-main/);

  // a release of a newer line than the README column
  assert.match(execFileSync('node', [script, 'badges', jobs, join(dir, 'next'), 'main', 'release', 'v9.4.0'], { encoding: 'utf8' }), /::warning::the release v9\.4\.0 is no 9\.3/);
});

test('the desktop cells are the legs of desktopeditors.yml', () => {
  const workflow = readFileSync(new URL('../.github/workflows/desktopeditors.yml', import.meta.url), 'utf8');
  const legs = [...workflow.matchAll(/platform: ([\w-]+), arch: (\w+)/g)].map((m) => `${m[1]} ${m[2]}`).sort();
  assert.deepEqual(legs, desktops.flatMap(({ os, arches }) => arches.map((a) => `${os} ${a}`)).sort());
});

test('desktop badges: only the desktop cells, main ones by their own source, stable ones by the release', () => {
  const dir = mkdtempSync(join(tmpdir(), 'badges-'));
  const jobs = join(dir, 'jobs.jsonl');
  writeFileSync(
    jobs,
    [
      { name: 'desktop / desktop (windows amd64)', conclusion: 'success', known: true, source: 'main' },
      { name: 'desktop / desktop (linux arm64)', conclusion: 'success', known: true, source: 'release' },
      { name: 'desktop / desktop (macos arm64)', conclusion: 'failure', known: false, source: 'release' },
      { name: 'stable / desktop (macos arm64)', conclusion: 'success', known: false },
    ]
      .map((j) => JSON.stringify(j))
      .join('\n'),
  );
  const script = fileURLToPath(new URL('matrix.mjs', import.meta.url));
  const summary = join(dir, 'summary.md');
  execFileSync('node', [script, 'desktop-badges', jobs, join(dir, 'desktop'), 'v9.3.10'], { env: { ...process.env, GITHUB_STEP_SUMMARY: summary } });
  const badge = (sub, id) => JSON.parse(readFileSync(join(dir, sub, `${id}.json`), 'utf8'));
  assert.deepEqual(
    readdirSync(join(dir, 'desktop')).sort(),
    desktops.flatMap(({ os, arches }) => arches.flatMap((a) => [`desktop-${os}-${a}-main.json`, `desktop-${os}-${a}-stable.json`])).sort(),
  );
  assert.equal(badge('desktop', 'desktop-windows-amd64-main').message, words.known);
  assert.equal(badge('desktop', 'desktop-macos-arm64-main').message, words.failed);
  assert.equal(badge('desktop', 'desktop-windows-arm64-main').message, words.skip);
  assert.equal(badge('desktop', 'desktop-macos-arm64-stable').message, words.ok);
  const tested = readFileSync(summary, 'utf8');
  assert.match(tested, /\| desktop-linux-arm64-main \| release \|/);
  assert.match(tested, /\| desktop-macos-arm64-stable \| 9\.3\.10 \|/);
  assert.doesNotMatch(tested, /desktop-windows-amd64-main/);
  // the DocumentServer run leaves the desktop cells alone
  execFileSync('node', [script, 'badges', jobs, join(dir, 'server'), 'main', 'stable', 'v9.3.10']);
  assert.ok(!readdirSync(join(dir, 'server')).some((f) => f.startsWith('desktop-')));
});
