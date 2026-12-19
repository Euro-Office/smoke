// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A package bug from known-issues.json. Either a workaround the install
 * applies (dependency names the distro lacks: a replacement, or "" for none)
 * or a check that is expected to fail. Once the package version reaches
 * fixedIn, neither applies.
 */
export interface KnownIssue {
  id: string;
  issue: string;
  title: string;
  distros?: string[]; // image names with or without tag, desktop legs <os>[:<arch>]; none: every package leg
  workaround?: 'dummy-deb' | 'rpm-nodeps';
  deps?: Record<string, string>;
  check?: string;
  fixedIn: string | null;
}

const data: { overview: string; issues: KnownIssue[] } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../known-issues.json'), 'utf8'),
);
/** The smoke issue that lists every finding and where it is tracked. */
export const overview = data.overview;
export const knownIssues = data.issues;

/** An entry's bug link plus the overview, for messages. */
export const seeAlso = (issue: string) => `${issue}, overview ${overview}`;

const matches = (k: KnownIssue, distro: string) => !k.distros || k.distros.some((d) => d === distro || d === distro.split(':')[0]);

const numbers = (v: string) => (v.match(/^(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number);

/** The package version is fixedIn or later (x.y.z only). */
export function reached(version: string, fixedIn: string | null): boolean {
  const [a, b] = [numbers(version), numbers(fixedIn ?? '')];
  if (a.length < 3 || b.length < 3) return false;
  const i = a.findIndex((n, j) => n !== b[j]);
  return i < 0 || a[i] > b[i];
}

/** A release build is <x.y.z>-<number>; nightlies (0~dev.5) and desktop builds of main (dev.42) are not. */
export const isRelease = (version: string) => /^\d+\.\d+\.\d+-\d+$/.test(version);

/**
 * A desktop leg as known-issues.json names it (windows, macos or linux, then
 * amd64 or arm64), and the version in the package's file name.
 */
export function desktopLeg(file: string, platform: string, arch: string) {
  const os = ({ win32: 'windows', darwin: 'macos' } as Record<string, string>)[platform] ?? platform;
  const version = /(\d+\.\d+\.\d+-[^-_]+)[-_](?:macos|windows|amd64|arm64)/.exec(file)?.[1] ?? '';
  return { leg: `${os}:${arch === 'x64' ? 'amd64' : arch}`, version };
}

/** Dependency names of `dpkg-deb -f Depends` or `rpm -qpR` output. */
export const depNames = (raw: string) =>
  raw.split(/[,|\n]/).map((d) => d.trim().split(/[\s(]/)[0]).filter(Boolean);

export interface Workaround {
  id: string;
  issue: string;
  workaround: string;
  /** dependencies of the entry the package still declares */
  still: string[];
  /** apply: the workaround is needed; stale: no longer needed, set fixedIn or drop the entry */
  state: 'apply' | 'stale';
}

/**
 * What to do about the workaround entries for a package. Applied only while
 * the package still declares a dependency the entry covers and fixedIn isn't
 * reached; past fixedIn the plain install shows whether it is fixed. A
 * package without the bug marks the entry stale: any package before fixedIn
 * (main may have the fix first), from fixedIn on only releases, like remindFixed.
 */
export function workarounds(distro: string, version: string, deps: string[], entries = knownIssues): Workaround[] {
  return entries
    .filter((k) => k.workaround && matches(k, distro))
    .flatMap((k): Workaround[] => {
      const still = Object.keys(k.deps ?? {}).filter((d) => deps.includes(d));
      const base = { id: k.id, issue: k.issue, workaround: k.workaround!, still };
      if (still.length && !reached(version, k.fixedIn)) return [{ ...base, state: 'apply' }];
      if (!still.length && (isRelease(version) || !reached(version, k.fixedIn))) return [{ ...base, state: 'stale' }];
      return [];
    });
}

/** The check entry for a test title on this package, with whether its fixedIn is reached. */
export function checkIssue(title: string, distro: string, version: string, entries = knownIssues) {
  const k = entries.find((e) => e.check === title && matches(e, distro));
  return k && { ...k, fixed: reached(version, k.fixedIn), stale: isRelease(version) };
}

/** The README "Known issues" table. */
export function readmeTable(entries = knownIssues): string {
  const legs = (k: KnownIssue) => (k.distros ?? ['every package']).join(', ');
  const how = (k: KnownIssue) =>
    k.workaround
      ? `${k.workaround}: ${Object.entries(k.deps ?? {}).map(([d, r]) => (r ? `${d} → ${r}` : `no ${d}`)).join(', ')}`
      : `expected failure of "${k.check}"`;
  const link = (url: string) => `[${url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\//, '$1#').replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/commit\/(\w{7})\w*/, '$1@$2')}](${url})`;
  return [
    `All findings and where they are tracked: [Euro-Office/smoke#${overview.split('/').pop()}](${overview})`,
    '',
    '| Issue | Legs | Problem | Workaround | Fixed in |',
    '| --- | --- | --- | --- | --- |',
    ...entries.map((k) => `| ${link(k.issue)} | ${legs(k)} | ${k.title} | ${how(k)} | ${k.fixedIn ?? 'open'} |`),
  ].join('\n');
}
