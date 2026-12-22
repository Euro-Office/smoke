// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { channels, fallback, line, newest, nightly, pick, stable } from './packages.mjs';

test('the daily run installs main and stable, a manual run one of them, the release or a run', () => {
  const workflow = readFileSync(new URL('../.github/workflows/documentserver.yml', import.meta.url), 'utf8');
  assert.deepEqual([...workflow.matchAll(/- cron: '([^']+)'/g)].map((m) => m[1]), ['0 10 * * *'], 'one daily run, no weekly one');
  assert.ok(!workflow.includes('github.event.schedule'), 'no job depends on which cron started the run');
  assert.deepEqual(channels('schedule', ''), ['main', 'stable']);
  assert.deepEqual(channels('workflow_dispatch', ''), ['main', 'stable']);
  assert.deepEqual(channels('workflow_dispatch', 'daily'), ['main', 'stable']);
  assert.deepEqual(channels('workflow_dispatch', 'main'), ['main']);
  assert.deepEqual(channels('workflow_dispatch', 'stable'), ['stable']);
  assert.deepEqual(channels('workflow_dispatch', 'release'), ['release']);
  assert.deepEqual(channels('workflow_dispatch', '50411318735'), ['50411318735']);
  assert.throws(() => channels('workflow_dispatch', '1/../x'));
});

test('the stable line of a release tag', () => {
  assert.equal(line('v9.3.10'), '9.3');
  assert.equal(line('v9.3.7-1'), '9.3');
  assert.equal(line('v10.0.0'), '10.0');
  assert.throws(() => line('nightly'));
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

test('picks the newest CI run the stable build dispatched past the release, with packages for both arches', () => {
  const run = (id, created, more = {}) => ({
    id,
    path: '.github/workflows/ci.yml',
    event: 'workflow_dispatch',
    actor: { login: 'github-actions[bot]' },
    status: 'completed',
    conclusion: 'success',
    head_branch: 'stable-9.3',
    head_sha: `sha${id}`,
    head_commit: { timestamp: '2026-12-19T10:00:00Z' },
    created_at: created,
    head_repository: { id: 1 },
    repository: { id: 1 },
    ...more,
  });
  const release = { sha: 'tag', date: '2026-12-19T07:33:32Z' };
  const packages = (id) => ['amd64', 'arm64'].map((arch) => artifact(`packages-${arch}`, id, '2026-12-19T12:00:00Z'));
  const runs = [
    run(1, '2026-12-18T12:00:00Z'),
    run(2, '2026-12-19T12:00:00Z', { head_sha: 'tag' }), // the release commit itself
    run(3, '2026-12-19T13:00:00Z', { status: 'in_progress', conclusion: null }),
    run(4, '2026-12-19T14:00:00Z', { event: 'push' }),
    run(5, '2026-12-19T15:00:00Z', { head_branch: 'stable-9.3.8' }),
    run(6, '2026-12-19T16:00:00Z', { path: '.github/workflows/release.yml' }),
    run(7, '2026-12-19T17:00:00Z', { head_repository: { id: 2 } }),
    run(8, '2026-12-19T18:00:00Z'), // packages-amd64 only
    run(9, '2026-12-19T19:00:00Z', { actor: { login: 'someone' } }), // a person's run, other submodule branches
    run(10, '2026-12-19T20:00:00Z', { head_commit: { timestamp: '2026-12-18T09:00:00Z' } }), // a commit before the release
  ];
  const artifacts = [1, 2, 3, 4, 5, 6, 7, 9, 10].flatMap(packages).concat(artifact('packages-amd64', 8, '2026-12-19T18:00:00Z'));
  assert.equal(stable(runs, artifacts, 'stable-9.3', release).id, 1);
  const rerun = run(12, '2026-12-18T14:00:00Z', { conclusion: 'failure', triggering_actor: { login: 'someone' } });
  assert.equal(stable([rerun, runs[0]], artifacts.concat(packages(12)), 'stable-9.3', release).id, 12, 're-run by a person, red test leg');
  const older = run(11, '2026-12-18T06:00:00Z');
  assert.equal(stable([older, runs[0]], artifacts.concat(packages(11)), 'stable-9.3', release).id, 1, 'the newest of two');
  assert.equal(stable(runs, artifacts, 'stable-9.3', { sha: 'sha1', date: '2026-12-19T11:00:00Z' }), undefined, 'nothing newer than the release');
  assert.equal(stable(runs, artifacts, 'stable-9.3.8', release), undefined, 'no patch branch');
  assert.equal(stable(runs, [], 'stable-9.3', release), undefined);
  assert.equal(stable([], artifacts, 'stable-9.3', release), undefined);
  // right after a release: the newest run is of the commit before it
  assert.equal(stable([runs[9]], artifacts, 'stable-9.3', release), undefined);
  const dir = mkdtempSync(join(tmpdir(), 'packages-'));
  writeFileSync(join(dir, 'runs.json'), JSON.stringify(runs));
  writeFileSync(join(dir, 'artifacts.json'), JSON.stringify(artifacts));
  const cli = (...args) => execFileSync('node', [fileURLToPath(new URL('packages.mjs', import.meta.url)), ...args], { encoding: 'utf8' });
  const files = [join(dir, 'runs.json'), join(dir, 'artifacts.json'), 'stable-9.3'];
  assert.equal(cli('stable', ...files, release.sha, release.date), '1 sha1\n');
  assert.equal(cli('stable', ...files, 'sha1', '2026-12-19T11:00:00Z'), '');
  assert.equal(cli('channels', 'schedule', ''), 'main stable\n');
  assert.equal(cli('line', 'v9.3.10'), '9.3\n');
});
