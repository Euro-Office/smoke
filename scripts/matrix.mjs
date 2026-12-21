#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

// The README status tables and their shields.io badges, from distros.json and
// the desktop legs: one column for main, one for the stable line.
//   node scripts/matrix.mjs check                 the README tables match the data
//   node scripts/matrix.mjs write                 rewrites the README tables
//   node scripts/matrix.mjs badges <jobs> <dir> <main source> <stable source> <release tag>
//                                                 one endpoint JSON per cell, from the run's jobs
//                                                 as JSON lines {name, conclusion, known}; the
//                                                 sources say what the package legs installed
//                                                 (main: main or release, stable: stable or release)
//   node scripts/matrix.mjs desktop-badges <jobs> <dir> <release tag>
//                                                 the same for the desktop cells, from the jobs of
//                                                 desktop-daily.yml, the main ones with their own source
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { line } from './packages.mjs';

const root = join(import.meta.dirname, '..');
const readme = join(root, 'README.md');
const distros = JSON.parse(readFileSync(join(root, 'distros.json'), 'utf8'));

/** The header of the stable column. The badges warn when the release is of a newer line. */
export const stableLine = '9.3';
export const channels = ['main', 'stable'];

// the image jobs of documentserver.yml: nightly (main), image and cluster-docs (the release)
const images = [
  { image: 'documentserver', title: 'documentserver image', arches: ['amd64', 'arm64'] },
  { image: 'cluster-docs', title: 'cluster-docs image', arches: ['amd64'] },
];
// the desktop job's matrix in desktopeditors.yml
export const desktops = [
  { os: 'windows', title: 'Windows (.exe)', arches: ['amd64', 'arm64'] },
  { os: 'macos', title: 'macOS (.dmg)', arches: ['arm64'] },
  { os: 'linux', title: 'Linux (.deb)', arches: ['amd64', 'arm64'] },
  { os: 'linux-rpm', title: 'Linux (.rpm)', arches: ['amd64', 'arm64'] },
];
const runsOf = (workflow) => `https://github.com/Euro-Office/smoke/actions/workflows/${workflow}?query=event%3Aschedule`;

const names = {
  ubuntu: 'Ubuntu',
  debian: 'Debian',
  fedora: 'Fedora',
  'rockylinux/rockylinux': 'Rocky',
  almalinux: 'AlmaLinux',
  'opensuse/leap': 'openSUSE Leap',
  'registry.suse.com/bci/bci-base': 'SLES BCI',
};
/** ubuntu:24.04 -> Ubuntu 24.04 */
export const human = (distro) => {
  const [image, tag] = distro.split(':');
  return names[image] ? `${names[image]} ${tag}` : distro;
};

export const cell = (target, name, arch, channel) => `${target}-${name.replace(/[^a-z0-9.]+/gi, '-')}-${arch}-${channel}`;

/** The cell of a job of documentserver.yml or desktop-daily.yml, by the names they give their legs. */
export function cellOf(job) {
  const pkg = /^packages-(amd64|arm64) \((main|stable) \w+ (\S+)\) \/ smoke$/.exec(job);
  if (pkg) return cell('package', pkg[3], pkg[1], pkg[2]);
  const nightly = /^nightly \((\S+) (amd64|arm64)\) \/ smoke$/.exec(job);
  if (nightly) return cell('image', nightly[1], nightly[2], 'main');
  const release = /^image \((amd64|arm64)\) \/ smoke$/.exec(job);
  if (release) return cell('image', 'documentserver', release[1], 'stable');
  if (job === 'cluster-docs / smoke') return cell('image', 'cluster-docs', 'amd64', 'stable');
  if (job === 'helm-nightly / smoke') return cell('helm', 'docs', 'amd64', 'main');
  if (job === 'helm / smoke') return cell('helm', 'docs', 'amd64', 'stable');
  const desktop = /^(desktop|stable) \/ desktop \((windows|macos|linux|linux-rpm) (amd64|arm64)\)$/.exec(job);
  if (desktop) return cell('desktop', desktop[2], desktop[3], desktop[1] === 'desktop' ? 'main' : 'stable');
}

const byArch = (target, name, arches) => (channel) => arches.map((a) => cell(target, name, a, channel));
const tiers = ['supported', 'candidate'];
const sections = [
  {
    title: 'DocumentServer packages',
    first: 'Distro',
    rows: [...new Set(tiers.flatMap((tier) => distros.filter((d) => d.tier === tier).map((d) => d.distro)))].map((distro) => {
      const entries = distros.filter((d) => d.distro === distro);
      return {
        name: `${human(distro)}${entries[0].tier === 'candidate' ? ' · candidate' : ''}`,
        ids: byArch('package', distro, entries.map((d) => d.arch)),
      };
    }),
  },
  {
    title: 'Images and Helm',
    first: 'Artifact',
    rows: [
      ...images.map(({ image, title, arches }) => ({ name: title, ids: byArch('image', image, arches) })),
      { name: 'Helm chart (Kubernetes-Docs main)', ids: byArch('helm', 'docs', ['amd64']) },
    ],
  },
  {
    title: 'Desktop editors',
    first: 'Package',
    workflow: 'desktop-daily.yml',
    rows: desktops.map(({ os, title, arches }) => ({ name: title, ids: byArch('desktop', os, arches) })),
  },
];
const cells = sections.flatMap((s) => s.rows.flatMap((r) => channels.flatMap(r.ids)));

function table() {
  return sections
    .map(({ title, first, rows, workflow = 'documentserver.yml' }) => {
      const badge = (id) =>
        `[![${id}](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/${id}.json)](${runsOf(workflow)})`;
      return [
        `**${title}**`,
        '',
        `| ${first} | main | ${stableLine} |`,
        '| --- | --- | --- |',
        ...rows.map(({ name, ids }) => `| ${name} | ${channels.map((c) => ids(c).map(badge).join(' ')).join(' | ')} |`),
      ].join('\n');
    })
    .join('\n\n');
}

// One badge width whatever the result: shields.io trims spaces but keeps the
// blank braille pattern, and these words padded like this all measure 118 px
// with an amd64 label, 114 with arm64. Measure again before changing a word:
// widths round per badge, so even the split of the padding matters.
const pad = (left, word, right) => '\u2800'.repeat(left) + word + '\u2800'.repeat(right);
export const words = { ok: pad(3, 'ok', 3), failed: pad(1, 'failed', 3), known: pad(1, 'known', 2), skip: pad(2, 'skip', 3) };

/** A leg's badge: known means it passed with expected failures (test.fail). */
export function status(conclusion, known) {
  if (conclusion === 'success') return known ? [words.known, 'yellow'] : [words.ok, 'brightgreen'];
  if (!conclusion || conclusion === 'skipped' || conclusion === 'cancelled') return [words.skip, 'lightgrey'];
  return [words.failed, 'red'];
}

/**
 * What a cell tested, when the column header doesn't say it: main's packages
 * and desktop builds that fell back to the release, and the stable column's
 * stable packages or release version.
 */
export function from(id, source, tag) {
  if (id.endsWith('-main')) return source === 'release' && /^(package|desktop)-/.test(id) ? 'release' : '';
  return source === 'stable' && id.startsWith('package-') ? 'stable' : (tag ?? '').replace(/^v/, '');
}

/** Writes the cells of one workflow: the desktop ones, or all others. A job's own source wins over the run's. */
function badges(jobsFile, dir, sources, tag, desktop = false) {
  if (tag && line(tag) !== stableLine)
    console.log(`::warning::the release ${tag} is no ${stableLine}: set stableLine in scripts/matrix.mjs and run node scripts/matrix.mjs write`);
  const results = new Map();
  for (const l of readFileSync(jobsFile, 'utf8').split('\n').filter(Boolean)) {
    const job = JSON.parse(l);
    const id = cellOf(job.name);
    if (id) results.set(id, [status(job.conclusion, job.known), job.source]);
  }
  mkdirSync(dir, { recursive: true });
  const tested = [];
  for (const id of cells.filter((c) => c.startsWith('desktop-') === desktop)) {
    const [[text, color], source] = results.get(id) ?? [status()];
    const channel = id.slice(id.lastIndexOf('-') + 1);
    const what = from(id, source ?? sources[channel], tag);
    if (what && text !== words.skip) tested.push(`| ${id} | ${what} |`);
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ schemaVersion: 1, label: id.split('-').at(-2), message: text, color }));
  }
  // the badges have no room for it: the run summary says what a cell tested when its column doesn't
  if (tested.length && process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### What the badges tested', '', '| Cell | Tested |', '| --- | --- |', ...tested, ''].join('\n'));
}

// generated README blocks: <!-- name:start --> ... <!-- name:end -->
const blocks = { status: table };

const inReadme = (text, name) => {
  const [start, end] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
  const [a, b] = [text.indexOf(start), text.indexOf(end)];
  if (a < 0 || b < a) throw new Error(`README.md has no ${start} ... ${end} block`);
  return { a: a + start.length, b };
};

if (process.argv[1] === import.meta.filename) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'badges') badges(args[0], args[1], { main: args[2], stable: args[3] }, args[4]);
  else if (mode === 'desktop-badges') badges(args[0], args[1], { main: 'main' }, args[2], true);
  else if (mode === 'write') {
    let text = readFileSync(readme, 'utf8');
    for (const [name, render] of Object.entries(blocks)) {
      const { a, b } = inReadme(text, name);
      text = `${text.slice(0, a)}\n${render()}\n${text.slice(b)}`;
    }
    writeFileSync(readme, text);
  } else if (mode === 'check') {
    const text = readFileSync(readme, 'utf8');
    const stale = Object.entries(blocks).filter(([name, render]) => {
      const { a, b } = inReadme(text, name);
      return text.slice(a, b).trim() !== render();
    });
    if (stale.length) {
      console.error(`README ${stale.map(([n]) => n).join(', ')} out of date: run node scripts/matrix.mjs write`);
      process.exit(1);
    }
  } else {
    console.error('usage: matrix.mjs check | write | badges <jobs> <dir> <main source> <stable source> <release tag> | desktop-badges <jobs> <dir> <release tag>');
    process.exit(2);
  }
}
