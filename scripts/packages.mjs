#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

// Which DocumentServer packages the distro legs of documentserver.yml install,
// per column of the README: main, the ones DocumentServer's nightly built
// from main, and stable, the ones of the newest manual CI run of the stable
// branch of the latest release's line past that release. Each falls back to
// the latest release packages without them (main until Euro-Office/smoke#17).
//   node scripts/packages.mjs channels <event> <input>   main and stable daily, else main, stable, release or a run id
//   node scripts/packages.mjs line <tag>                  the stable line of a release tag: v9.3.10 -> 9.3
//   node scripts/packages.mjs pick <arch> <artifacts.json> [run-id]
//                         "<run id> <head sha>" of the artifact packages-<arch>, or nothing
//   node scripts/packages.mjs stable <runs.json> <artifacts.json> <branch> <release sha> <release commit date>
//                         "<run id> <head sha>" of the stable build, or nothing
//   node scripts/packages.mjs fallback <source> <amd64 pick> <arm64 pick>   the source to install
//   node scripts/packages.mjs newest <name> <branch> <artifacts.json>
//                         "<run id> <head sha>" of the newest artifact of that branch, or nothing
//                         (desktopeditors.yml: the builds of DesktopEditors main)

/** The head branch of DocumentServer's nightly build, a pull request into main. */
export const nightly = 'chore/nightly-submodule-bump';

/** What the package legs install: both columns daily, else main, stable, release or a DocumentServer run id. */
export function channels(event, input) {
  const picked = event === 'schedule' || !input ? 'daily' : input;
  if (!/^(daily|main|stable|release|\d+)$/.test(picked)) throw new Error(`packages: daily, main, stable, release or a run id, not ${picked}`);
  return picked === 'daily' ? ['main', 'stable'] : [picked];
}

/** The stable line of a release tag, whose branch is stable-<line>: v9.3.10 -> 9.3. */
export function line(tag) {
  const m = /^v(\d+\.\d+)\./.exec(tag);
  if (!m) throw new Error(`no release tag: ${tag}`);
  return m[1];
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

/** The stable branches, one per line; stable-9.3.8 style branches are old patch branches. */
export const stableBranch = /^stable-\d+\.\d+$/;

/**
 * The stable build: the newest completed CI run of the stable branch that
 * DocumentServer's daily stable build dispatched (actor github-actions[bot],
 * which stays when a person re-runs it, unlike a person's own run with other
 * submodule branches), with packages for both arches, of a commit newer than
 * the release. Red test legs don't matter: the daily legs test the packages.
 * Right after a release the newest run is still of a commit before it:
 * nothing to test but the release then.
 */
export const stable = (runs, artifacts, branch, release) =>
  runs
    .filter(
      (r) =>
        stableBranch.test(branch) &&
        r.path === '.github/workflows/ci.yml' &&
        r.event === 'workflow_dispatch' &&
        r.actor?.login === 'github-actions[bot]' &&
        r.status === 'completed' &&
        r.head_branch === branch &&
        r.head_repository?.id === r.repository?.id &&
        r.head_sha !== release.sha &&
        Date.parse(r.head_commit?.timestamp) > Date.parse(release.date) &&
        pick(artifacts, 'amd64', r.id) &&
        pick(artifacts, 'arm64', r.id),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

/** main without packages for every arch falls back to the release; a given run id never does. */
export const fallback = (source, amd64, arm64) => (source === 'main' && !(amd64 && arm64) ? 'release' : source);

if (process.argv[1] === import.meta.filename) {
  const [mode, ...args] = process.argv.slice(2);
  const { readFileSync } = await import('node:fs');
  const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const print = (a) => a && console.log(a.workflow_run.id, a.workflow_run.head_sha);
  if (mode === 'channels') console.log(channels(...args).join(' '));
  else if (mode === 'line') console.log(line(args[0]));
  else if (mode === 'pick') print(pick(json(args[1]), args[0], args[2]));
  else if (mode === 'stable') {
    const run = stable(json(args[0]), json(args[1]), args[2], { sha: args[3], date: args[4] });
    if (run) console.log(run.id, run.head_sha);
  } else if (mode === 'newest') print(newest(json(args[2]), args[0], args[1]));
  else if (mode === 'fallback') console.log(fallback(...args));
  else {
    console.error(
      'usage: packages.mjs channels <event> <input> | line <tag> | pick <arch> <artifacts.json> [run-id] | stable <runs.json> <artifacts.json> <branch> <release sha> <release commit date> | newest <name> <branch> <artifacts.json> | fallback <source> <amd64 pick> <arm64 pick>',
    );
    process.exit(2);
  }
}
