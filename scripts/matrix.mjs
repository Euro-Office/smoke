#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

// The README status table and its shields.io badges, from distros.json and
// the desktop legs, and the README known issues table from known-issues.json.
//   node scripts/matrix.mjs check                 the README tables match the data
//   node scripts/matrix.mjs write                 rewrites the README tables
//   node scripts/matrix.mjs badges <jobs> <dir> [source]
//                                                 one endpoint JSON per cell, from the run's jobs
//                                                 as JSON lines {name, conclusion, known}; source
//                                                 release labels the package cells
//   node scripts/matrix.mjs desktop-badges <jobs> <dir>
//                                                 the same for the desktop cells, from the jobs of
//                                                 desktop-daily.yml, with their own source each
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readmeTable } from '../lib/known-issues.ts';

const root = join(import.meta.dirname, '..');
const readme = join(root, 'README.md');
const distros = JSON.parse(readFileSync(join(root, 'distros.json'), 'utf8'));
// the nightly job's matrix in documentserver.yml
const images = [
  { image: 'documentserver', arches: ['amd64', 'arm64'] },
  { image: 'cluster-docs', arches: ['amd64'] },
];
// the desktop job's matrix in desktopeditors.yml
export const desktops = [
  { os: 'windows', title: 'Windows (.exe)', arches: ['amd64', 'arm64'] },
  { os: 'macos', title: 'macOS (.dmg)', arches: ['arm64'] },
  { os: 'linux', title: 'Linux (.deb)', arches: ['amd64', 'arm64'] },
];
const arches = ['amd64', 'arm64'];
const runsOf = (workflow) => `https://github.com/Euro-Office/smoke/actions/workflows/${workflow}?query=event%3Aschedule`;

export const cell = (target, name, arch) => `${target}-${name.replace(/[^a-z0-9.]+/gi, '-')}-${arch}`;

/** The cell of a job of documentserver.yml or desktop-daily.yml, by the names they give their legs. */
export function cellOf(job) {
  const pkg = /^packages-(amd64|arm64) \(\w+ (\S+)\) \/ smoke$/.exec(job);
  if (pkg) return cell('package', pkg[2], pkg[1]);
  const img = /^nightly \((\S+) (amd64|arm64)\) \/ smoke$/.exec(job);
  if (img) return cell('image', img[1], img[2]);
  if (job === 'helm-nightly / smoke') return cell('helm', 'docs', 'amd64');
  const desktop = /^desktop \/ desktop \((windows|macos|linux) (amd64|arm64)\)$/.exec(job);
  if (desktop) return cell('desktop', desktop[1], desktop[2]);
}

const rows = [
  ...['supported', 'candidate'].map((tier) => ({
    title: `${tier[0].toUpperCase()}${tier.slice(1)} packages`,
    first: 'Distro',
    rows: [...new Set(distros.filter((d) => d.tier === tier).map((d) => d.distro))].map((distro) => ({
      name: distro,
      cells: distros.filter((d) => d.distro === distro).map((d) => [d.arch, cell('package', distro, d.arch)]),
    })),
  })),
  {
    title: 'Nightly images',
    first: 'Image',
    rows: images.map(({ image, arches }) => ({ name: image, cells: arches.map((a) => [a, cell('image', image, a)]) })),
  },
  {
    title: 'Helm chart with the nightly images',
    first: 'Chart',
    rows: [{ name: 'docs (Kubernetes-Docs main)', cells: [['amd64', cell('helm', 'docs', 'amd64')]] }],
  },
  {
    title: 'Desktop editors of DesktopEditors main',
    first: 'Package',
    workflow: 'desktop-daily.yml',
    rows: desktops.map(({ os, title, arches }) => ({ name: title, cells: arches.map((a) => [a, cell('desktop', os, a)]) })),
  },
];
const cells = rows.flatMap((s) => s.rows.flatMap((r) => r.cells.map(([, id]) => id)));

function table() {
  return rows
    .map(({ title, first, rows, workflow = 'documentserver.yml' }) => {
      const badge = (id) =>
        `[![${id}](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/${id}.json)](${runsOf(workflow)})`;
      return [
        `**${title}**`,
        '',
        `| ${first} | ${arches.join(' | ')} |`,
        `| --- |${arches.map(() => ' --- |').join('')}`,
        ...rows.map(({ name, cells }) => {
          const ids = Object.fromEntries(cells);
          return `| ${name} | ${arches.map((a) => (ids[a] ? badge(ids[a]) : '')).join(' | ')} |`;
        }),
      ].join('\n');
    })
    .join('\n\n');
}

/** A leg's badge: known means it passed with expected failures (test.fail). */
export function status(conclusion, known) {
  if (conclusion === 'success') return known ? ['known issue', 'yellow'] : ['passing', 'brightgreen'];
  if (!conclusion || conclusion === 'skipped' || conclusion === 'cancelled') return ['unknown', 'lightgrey'];
  return ['failing', 'red'];
}

/** The package and desktop cells say which builds they tested when those weren't main's. */
export const message = (id, text, source) =>
  source === 'release' && /^(package|desktop)-/.test(id) ? `${text} (release)` : text;

/** Writes the cells of one workflow: the desktop ones, or all others. A job's own source wins over the run's. */
function badges(jobsFile, dir, source, desktop = false) {
  const results = new Map();
  for (const line of readFileSync(jobsFile, 'utf8').split('\n').filter(Boolean)) {
    const job = JSON.parse(line);
    const id = cellOf(job.name);
    if (id) results.set(id, [...status(job.conclusion, job.known), job.source ?? source]);
  }
  mkdirSync(dir, { recursive: true });
  for (const id of cells.filter((c) => c.startsWith('desktop-') === desktop)) {
    const [text, color, from] = results.get(id) ?? [...status(), source];
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ schemaVersion: 1, label: id.split('-').pop(), message: message(id, text, from), color }));
  }
}

// generated README blocks: <!-- name:start --> ... <!-- name:end -->
const blocks = { status: table, 'known-issues': readmeTable };

const inReadme = (text, name) => {
  const [start, end] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
  const [a, b] = [text.indexOf(start), text.indexOf(end)];
  if (a < 0 || b < a) throw new Error(`README.md has no ${start} ... ${end} block`);
  return { a: a + start.length, b };
};

if (process.argv[1] === import.meta.filename) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'badges') badges(args[0], args[1], args[2]);
  else if (mode === 'desktop-badges') badges(args[0], args[1], undefined, true);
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
    console.error('usage: matrix.mjs check | write | badges <jobs> <dir> [source] | desktop-badges <jobs> <dir>');
    process.exit(2);
  }
}
