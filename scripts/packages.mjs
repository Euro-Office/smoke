#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

// Which DocumentServer packages the distro legs of documentserver.yml install:
// the ones DocumentServer's nightly built from main (daily), or the latest
// release (weekly, for distro-side drift).
//   node scripts/packages.mjs source <event> <schedule> <input>   main, release or a run id
//   node scripts/packages.mjs pick <arch> <artifacts.json> [run-id]
//                         "<run id> <head sha>" of the artifact packages-<arch>, or nothing

/** The weekly cron of documentserver.yml that installs the release packages. */
export const weekly = '0 12 * * 1';
/** The head branch of DocumentServer's nightly build, a pull request into main. */
export const nightly = 'chore/nightly-submodule-bump';

/** What the package legs install: main, release, or a DocumentServer run id from a manual run. */
export function source(event, schedule, input) {
  if (event === 'schedule') return schedule === weekly ? 'release' : 'main';
  const picked = input || 'main';
  if (!/^(main|release|\d+)$/.test(picked)) throw new Error(`packages: main, release or a run id, not ${picked}`);
  return picked;
}

/**
 * The newest unexpired packages-<arch> artifact of the given DocumentServer
 * run, else of its nightly: the nightly branch, pushed to DocumentServer itself.
 */
export function pick(artifacts, arch, runId) {
  return artifacts
    .filter(
      (a) =>
        a.name === `packages-${arch}` &&
        !a.expired &&
        (runId
          ? String(a.workflow_run.id) === String(runId)
          : a.workflow_run.head_branch === nightly && a.workflow_run.head_repository_id === a.workflow_run.repository_id),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

if (process.argv[1] === import.meta.filename) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'source') console.log(source(...args));
  else if (mode === 'pick') {
    const { readFileSync } = await import('node:fs');
    const a = pick(JSON.parse(readFileSync(args[1], 'utf8')), args[0], args[2]);
    if (a) console.log(a.workflow_run.id, a.workflow_run.head_sha);
  } else {
    console.error('usage: packages.mjs source <event> <schedule> <input> | pick <arch> <artifacts.json> [run-id]');
    process.exit(2);
  }
}
