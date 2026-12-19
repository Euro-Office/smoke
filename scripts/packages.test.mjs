// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { fallback, newest, nightly, pick, source, weekly } from './packages.mjs';

test('the daily run installs main, the weekly run the release', () => {
  const workflow = readFileSync(new URL('../.github/workflows/documentserver.yml', import.meta.url), 'utf8');
  const crons = [...workflow.matchAll(/- cron: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(crons.includes(weekly), `documentserver.yml has no cron '${weekly}'`);
  assert.equal(workflow.split(`github.event.schedule != '${weekly}'`).length - 1, 3, 'the nightly jobs and the badges skip the weekly run');
  for (const cron of crons) assert.equal(source('schedule', cron, ''), cron === weekly ? 'release' : 'main');
  assert.equal(source('workflow_dispatch', '', ''), 'main');
  assert.equal(source('workflow_dispatch', '', 'release'), 'release');
  assert.equal(source('workflow_dispatch', '', '50411318735'), '50411318735');
  assert.throws(() => source('workflow_dispatch', '', '1/../x'));
});

test('main without packages for every arch falls back to the release, a given run never does', () => {
  assert.equal(fallback('main', '7 abc', '8 def'), 'main');
  assert.equal(fallback('main', '', ''), 'release');
  assert.equal(fallback('main', '7 abc', ''), 'release');
  assert.equal(fallback('main'), 'release');
  assert.equal(fallback('release', '', ''), 'release');
  assert.equal(fallback('50411318735', '', ''), '50411318735');
  const cli = (...args) => execFileSync('node', [fileURLToPath(new URL('packages.mjs', import.meta.url)), 'fallback', ...args], { encoding: 'utf8' });
  assert.equal(cli('main', '', '8 def'), 'release\n');
  assert.equal(cli('main', '7 abc', '8 def'), 'main\n');
});

const artifact = (name, run, created, more = {}) => ({
  name,
  expired: false,
  created_at: created,
  workflow_run: { id: run, head_branch: nightly, head_repository_id: 1, repository_id: 1, ...more },
});

test('picks the newest unexpired packages of the nightly, or of a given run', () => {
  const artifacts = [
    artifact('packages-amd64', 1, '2026-12-18T12:00:00Z'),
    artifact('packages-amd64', 2, '2026-12-19T12:00:00Z'),
    artifact('packages-arm64', 3, '2026-12-19T13:00:00Z'),
    artifact('packages-amd64', 4, '2026-12-19T14:00:00Z', { head_branch: 'release/v9.3.10' }),
    // a fork's branch of the same name
    artifact('packages-amd64', 5, '2026-12-19T15:00:00Z', { head_repository_id: 2 }),
    { ...artifact('packages-amd64', 6, '2026-12-19T16:00:00Z'), expired: true },
  ];
  assert.equal(pick(artifacts, 'amd64').workflow_run.id, 2);
  assert.equal(pick(artifacts, 'arm64').workflow_run.id, 3);
  assert.equal(pick(artifacts, 'amd64', '4').workflow_run.id, 4);
  assert.equal(pick(artifacts, 'arm64', '4'), undefined);
  assert.equal(pick(artifacts, 'amd64', '6'), undefined);
  assert.equal(pick([], 'amd64'), undefined);
});

test('prints the run id and head commit for the workflow', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'packages-')), 'artifacts.json');
  writeFileSync(file, JSON.stringify([artifact('packages-amd64', 7, '2026-12-19T12:00:00Z', { head_sha: 'abc' })]));
  const cli = (...args) => execFileSync('node', [fileURLToPath(new URL('packages.mjs', import.meta.url)), 'pick', ...args], { encoding: 'utf8' });
  assert.equal(cli('amd64', file), '7 abc\n');
  assert.equal(cli('arm64', file), '');
});

test('picks the newest unexpired build of DesktopEditors main', () => {
  const build = (run, created, more) => artifact('linux-packages-euro-office-arm64', run, created, { head_branch: 'main', head_sha: `sha${run}`, ...more });
  const artifacts = [
    build(1, '2026-12-17T18:00:00Z'),
    build(2, '2026-12-18T13:00:00Z'),
    { ...build(3, '2026-12-18T20:00:00Z'), expired: true },
    build(4, '2026-12-19T10:00:00Z', { head_branch: 'fix/x' }),
    build(5, '2026-12-19T11:00:00Z', { head_repository_id: 2 }),
    artifact('linux-packages-nextcloud-office-arm64', 6, '2026-12-19T12:00:00Z', { head_branch: 'main' }),
  ];
  assert.equal(newest(artifacts, 'linux-packages-euro-office-arm64', 'main').workflow_run.id, 2);
  assert.equal(newest(artifacts, 'linux-packages-euro-office-amd64', 'main'), undefined);
  const file = join(mkdtempSync(join(tmpdir(), 'packages-')), 'artifacts.json');
  writeFileSync(file, JSON.stringify(artifacts));
  const cli = (...args) => execFileSync('node', [fileURLToPath(new URL('packages.mjs', import.meta.url)), 'newest', ...args], { encoding: 'utf8' });
  assert.equal(cli('linux-packages-euro-office-arm64', 'main', file), '2 sha2\n');
  assert.equal(cli('linux-packages-euro-office-amd64', 'main', file), '');
});
