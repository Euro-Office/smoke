// SPDX-FileCopyrightText: Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('rerun-unstarted.sh', import.meta.url));
const macMain = 'desktop / desktop (macos arm64)';
const macStable = 'stable / desktop (macos arm64)';
const ran = (name, conclusion) => ({ name, conclusion, runner_id: 7 });
const noRunner = (name) => ({ name, conclusion: 'cancelled', runner_id: 0 });

// A run on a fake GitHub: each re-run is a new attempt with new job ids, the
// job taking its next planned result. It runs the script's own --jq filters.
const gh = `#!/usr/bin/env node
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const file = process.env.STATE;
const s = JSON.parse(fs.readFileSync(file));
const args = process.argv.slice(2);
const rerun = /jobs\\/(\\d+)\\/rerun$/.exec(args.join(' '));
if (rerun) {
  const job = s.jobs.find((j) => j.id === Number(rerun[1]));
  if (s.stale) throw new Error('the last re-run has not finished');
  if (!job) throw new Error('no such job in the latest attempt');
  s.reruns.push(job.name);
  Object.assign(job, s.plan[job.name].shift());
  s.jobs.forEach((j) => (j.id += 100));
  s.attempt++;
  s.stale = 2;
  if (s.cancelAfter === s.reruns.length) s.cancelled = true;
} else {
  const failed = s.jobs.some((j) => j.conclusion !== 'success');
  if (s.failRun && args.at(-1) === '.conclusion') { console.error('HTTP 502'); process.exit(1); }
  const answer = args[1].includes('/jobs?') ? { jobs: s.jobs } : args[1].includes('/workflows/9/') ? { workflow_runs: s.runs } : {
    workflow_id: 9,
    // right after the request the API still shows the old attempt
    run_attempt: s.attempt - (s.stale > 0),
    status: 'completed',
    conclusion: s.cancelled ? 'cancelled' : failed ? 'failure' : 'success',
  };
  if (args.at(-1).includes('.status') && s.stale) s.stale--;
  process.stdout.write(execFileSync('jq', ['-r', args[args.indexOf('--jq') + 1]], { input: JSON.stringify(answer) }));
}
fs.writeFileSync(file, JSON.stringify(s));
`;

function rerun(jobs, plan = {}, more = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rerun-'));
  const state = join(dir, 'state.json');
  writeFileSync(state, JSON.stringify({ attempt: 1, stale: 0, reruns: [], plan, runs: [{ id: 5, event: 'schedule' }, { id: 8, event: 'pull_request' }], jobs: jobs.map((j, i) => ({ id: i + 1, ...j })), ...more }));
  writeFileSync(join(dir, 'gh'), gh);
  chmodSync(join(dir, 'gh'), 0o755);
  try {
    const out = execFileSync(script, ['5', '3', '0', '0'], {
      env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', STATE: state },
      encoding: 'utf8',
      timeout: 30_000,
    });
    return { out, reruns: JSON.parse(readFileSync(state, 'utf8')).reruns };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test('re-runs only the jobs without a runner, until they got one', () => {
  const { out, reruns } = rerun(
    [ran('desktop / desktop (windows amd64)', 'failure'), ran('desktop / desktop (linux amd64)', 'cancelled'), noRunner(macMain), noRunner(macStable)],
    { [macMain]: [noRunner(macMain), ran(macMain, 'success')], [macStable]: [ran(macStable, 'failure')] },
  );
  assert.deepEqual(reruns, [macMain, macStable, macMain]);
  assert.doesNotMatch(out, /::warning/);
});

test('gives up after three rounds with a warning', () => {
  const { out, reruns } = rerun([noRunner(macMain)], { [macMain]: Array(9).fill(noRunner(macMain)) });
  assert.equal(reruns.length, 3);
  assert.match(out, /::warning::still no runner after 3 rounds: desktop \/ desktop \(macos arm64\)/);
});

test('leaves a cancelled run alone, also between two re-runs', () => {
  const jobs = [noRunner(macMain), noRunner(macStable)];
  assert.deepEqual(rerun(jobs, {}, { cancelled: true }).reruns, []);
  assert.deepEqual(rerun(jobs, { [macMain]: [noRunner(macMain)] }, { cancelAfter: 1 }).reruns, [macMain]);
});

test('leaves a run alone that is not the newest on main', () => {
  assert.deepEqual(rerun([noRunner(macMain)], {}, { runs: [{ id: 6, event: 'schedule' }, { id: 5, event: 'schedule' }] }).reruns, []);
});

test('fails when GitHub does not answer', () => {
  assert.throws(() => rerun([noRunner(macMain)], {}, { failRun: true }), /502/);
});

test('does nothing when every job got a runner', () => {
  assert.deepEqual(rerun([ran(macMain, 'failure')]).reruns, []);
});
