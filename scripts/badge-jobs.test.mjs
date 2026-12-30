// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('badge-jobs.sh', import.meta.url));

test('keeps the annotations of jobs a re-run did not run again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'badge-jobs-'));
  const job = (id, name, run_attempt, started_at, conclusion = 'success') => ({ id, name, conclusion, started_at, run_attempt });
  // attempt 2 copies "kept" under a new id without annotations and runs "rerun" again
  const jobs = [job(1, 'kept', 1, 'a'), job(2, 'rerun', 1, 'b', 'failure'), job(3, 'kept', 2, 'a'), job(4, 'rerun', 2, 'c')];
  writeFileSync(join(dir, 'jobs'), jobs.map((j) => JSON.stringify(j)).join('\n'));
  // fake gh, applying no --jq: it answers with what the filters would give
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
case $2 in
  */check-runs/1/*) echo '["known issue"]' ;;
  */check-runs/2/*) echo '["old failure"]' ;;
  */check-runs/*) echo '[]' ;;
  *filter=all*) cat '${join(dir, 'jobs')}' ;;
  *) tail -n 2 '${join(dir, 'jobs')}' ;;
esac
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
  try {
    const out = execFileSync(script, ['7'], {
      env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r' },
      encoding: 'utf8',
    });
    assert.deepEqual(out.trim().split('\n').map((l) => JSON.parse(l)), [
      { name: 'kept', conclusion: 'success', titles: ['known issue'] },
      { name: 'rerun', conclusion: 'success', titles: [] },
    ]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
