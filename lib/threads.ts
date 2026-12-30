// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { spawnSync } from 'node:child_process';

// longer than the `timeout` inside a command, so that one ends it first
const output = (cmd: string, args: string[], timeout = 40_000) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  return `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ?? ''}`;
};

/**
 * gdb and a screenshot tool, installed only once something failed: installed
 * up front, their libraries could hide ones the package fails to depend on.
 * CI's Ubuntu runners only; elsewhere it does nothing.
 */
export function installTools(run = output): void {
  if (process.env.CI && process.platform === 'linux')
    run('sudo', ['-n', 'timeout', '-k', '5', '60', 'apt-get', 'install', '-y', '-q', '--no-install-recommends', 'imagemagick', 'gdb'], 70_000);
}

/** Linux: what each thread of a process group is doing, and the stacks (gdb, needs sudo), for a hung app. */
export function threadDump(pgid: number, run = output, budget = 90_000): string {
  const ps = run('ps', ['-eLo', 'pgid=,pid=,tid=,stat=,wchan:32=,comm=']);
  const threads = ps.split('\n').filter((line) => Number(line.trim().split(/\s+/)[0]) === pgid);
  // no ps (the rpm containers): say so instead of attaching nothing
  if (!threads.length) return `no threads of group ${pgid}: ${ps.slice(0, 2000)}`;
  const pids = [...new Set(threads.map((line) => line.trim().split(/\s+/)[1]))];
  const end = Date.now() + budget;
  const stacks = pids.map((pid) => {
    if (Date.now() >= end) return `== ${pid}\nskipped, out of time`;
    return `== ${pid}\n${run('sudo', ['-n', 'timeout', '-k', '5', '30', 'gdb', '-p', pid, '-batch', '-ex', 'thread apply all bt'])}`;
  });
  return [threads.join('\n'), ...stacks].join('\n');
}
