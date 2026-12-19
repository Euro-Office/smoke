#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

// Which DocumentServer packages the distro legs of documentserver.yml install:
// the ones DocumentServer's nightly built from main (daily), or the latest
// release (weekly, for distro-side drift). The daily run falls back to the
// release while the nightly keeps no packages (Euro-Office/smoke#17).
//   node scripts/packages.mjs source <event> <schedule> <input>   main, release or a run id
//   node scripts/packages.mjs pick <arch> <artifacts.json> [run-id]
//                         "<run id> <head sha>" of the artifact packages-<arch>, or nothing
//   node scripts/packages.mjs fallback <source> <amd64 pick> <arm64 pick>   the source to install
//   node scripts/packages.mjs newest <name> <branch> <artifacts.json>
//                         "<run id> <head sha>" of the newest artifact of that branch, or nothing
//                         (desktopeditors.yml: the builds of DesktopEditors main)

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
 * The newest unexpired artifact of the given name: of the given run, else of
 * the branch, pushed to the repository itself (no fork's branch of that name).
 */
export function newest(artifacts, name, branch, runId) {
  return artifacts
    .filter(
      (a) =>
        a.name === name &&
        !a.expired &&
        (runId
          ? String(a.workflow_run.id) === String(runId)
          : a.workflow_run.head_branch === branch && a.workflow_run.head_repository_id === a.workflow_run.repository_id),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

/** The newest packages-<arch> of the given DocumentServer run, else of its nightly. */
export const pick = (artifacts, arch, runId) => newest(artifacts, `packages-${arch}`, nightly, runId);

/** main without packages for every arch falls back to the release; a given run id never does. */
export const fallback = (source, amd64, arm64) => (source === 'main' && !(amd64 && arm64) ? 'release' : source);

if (process.argv[1] === import.meta.filename) {
  const [mode, ...args] = process.argv.slice(2);
  const { readFileSync } = await import('node:fs');
  const print = (a) => a && console.log(a.workflow_run.id, a.workflow_run.head_sha);
  if (mode === 'source') console.log(source(...args));
  else if (mode === 'pick') print(pick(JSON.parse(readFileSync(args[1], 'utf8')), args[0], args[2]));
  else if (mode === 'newest') print(newest(JSON.parse(readFileSync(args[2], 'utf8')), args[0], args[1]));
  else if (mode === 'fallback') console.log(fallback(...args));
  else {
    console.error('usage: packages.mjs source <event> <schedule> <input> | pick <arch> <artifacts.json> [run-id] | newest <name> <branch> <artifacts.json> | fallback <source> <amd64 pick> <arm64 pick>');
    process.exit(2);
  }
}
