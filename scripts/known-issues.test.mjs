// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkIssue, depNames, desktopLeg, knownIssues, overview, reached, workarounds } from '../lib/known-issues.ts';

const entry = {
  id: 'x',
  issue: 'https://example.org/1',
  title: 'x',
  distros: ['ubuntu:26.04'],
  workaround: 'dummy-deb',
  deps: { libxml2: '' },
  fixedIn: '9.3.10',
};
const states = (version, deps, e = entry) => workarounds('ubuntu:26.04', version, deps, [e]).map((w) => w.state);

test('compares x.y.z against fixedIn', () => {
  assert.equal(reached('9.3.9-0', '9.3.10'), false);
  assert.equal(reached('9.3.10-0', '9.3.10'), true);
  assert.equal(reached('9.4.0-0~dev.5', '9.3.10'), true);
  assert.equal(reached('9.3.9-0', null), false);
  assert.equal(reached('garbage', '9.3.10'), false);
});

test('applies a workaround only while needed and before fixedIn', () => {
  assert.deepEqual(states('9.3.9-0', ['libxml2', 'curl']), ['apply']);
  // fixedIn reached but still broken: no workaround, the plain install fails
  assert.deepEqual(states('9.3.10-0', ['libxml2']), []);
  // a release without the bug: drop the entry, with or without fixedIn
  assert.deepEqual(states('9.3.10-0', ['curl']), ['stale']);
  assert.deepEqual(states('9.3.9-1', ['curl'], { ...entry, fixedIn: null }), ['stale']);
  // a nightly without the bug: nothing new past fixedIn, a reminder before it
  assert.deepEqual(states('9.4.0-0~dev.5', ['curl']), []);
  assert.deepEqual(states('9.4.0-dev.1', ['curl'], { ...entry, fixedIn: null }), ['stale']);
  assert.deepEqual(states('9.4.0-dev.1', ['libxml2'], { ...entry, fixedIn: null }), ['apply']);
  assert.deepEqual(workarounds('debian:13', '9.3.9-0', ['libxml2'], [entry]), []);
});

test('marks a check entry fixed from fixedIn on, matching the image name', () => {
  const check = { ...entry, workaround: undefined, distros: ['fedora'], check: 'nginx' };
  assert.equal(checkIssue('nginx', 'fedora:45', '9.3.9-0', [check]).fixed, false);
  assert.equal(checkIssue('nginx', 'fedora:45', '9.3.10-0', [check]).fixed, true);
  assert.equal(checkIssue('nginx', 'debian:13', '9.3.9-0', [check]), undefined);
  // the "remove the entry" reminder: releases only
  assert.equal(checkIssue('nginx', 'fedora:45', '9.3.10-0', [check]).stale, true);
  assert.equal(checkIssue('nginx', 'fedora:45', '9.4.0-0~dev.5', [check]).stale, false);
  assert.equal(checkIssue('nginx', 'debian:13', '9.3.9-0', [{ ...check, distros: undefined }]).fixed, false);
});

test('reads dependency names from dpkg and rpm', () => {
  assert.deepEqual(depNames('ca-certificates, libcurl3 | libcurl4, nginx-extras (>= 1.3.13)'), [
    'ca-certificates',
    'libcurl3',
    'libcurl4',
    'nginx-extras',
  ]);
  assert.deepEqual(depNames('libstdc++ >= 4.8.4\n/usr/bin/psql\nrpmlib(CompressedFileNames) <= 3.0.4-1'), [
    'libstdc++',
    '/usr/bin/psql',
    'rpmlib',
  ]);
});

test('known-issues.json entries are well formed', () => {
  const distros = JSON.parse(readFileSync(new URL('../distros.json', import.meta.url), 'utf8')).map((d) => d.distro);
  const spec = (path) => readFileSync(new URL(`../checks/${path}`, import.meta.url), 'utf8');
  const systemd = spec('server/systemd.spec.ts');
  // the edit checks are one per format
  const desktop = ['bundle', 'edit'].map((f) => spec(`desktop/${f}.spec.ts`)).join('\n');
  const desktopTitles = ['docx', 'xlsx'].map((f) => desktop.replaceAll('`opens, edits and saves a ${format}`', `'opens, edits and saves a ${f}'`)).join('\n');
  const isDesktop = (k) => k.id.startsWith('desktop-');
  for (const k of knownIssues) {
    assert.match(k.issue, /^https:\/\//, k.id);
    assert.ok(!!k.workaround !== !!k.check, `${k.id}: a workaround or a check`);
    if (k.check && isDesktop(k))
      assert.ok(desktopTitles.includes(`test('${k.check}'`), `${k.id}: no check "${k.check}" in checks/desktop`);
    else if (k.check) assert.ok(systemd.includes(`test('${k.check}'`), `${k.id}: no check "${k.check}" in systemd.spec.ts`);
    if (k.workaround) assert.ok(['dummy-deb', 'rpm-nodeps'].includes(k.workaround) && Object.keys(k.deps).length, k.id);
    assert.ok(k.fixedIn === null || /^\d+\.\d+\.\d+$/.test(k.fixedIn), k.id);
    if (isDesktop(k)) {
      assert.ok(!k.workaround && k.distros?.length, `${k.id}: a check on named desktop legs`);
      for (const d of k.distros) assert.match(d, /^(windows|macos|linux|linux-rpm)(:(amd64|arm64))?$/, k.id);
    } else
      for (const d of k.distros ?? []) assert.ok(distros.some((x) => x === d || x.split(':')[0] === d), `${k.id}: ${d} not in distros.json`);
  }
  assert.equal(new Set(knownIssues.map((k) => k.id)).size, knownIssues.length, 'unique ids');
  assert.match(overview, /^https:\/\/github.com\/Euro-Office\/smoke\/issues\/\d+$/);
});

test('names a desktop leg and its version, which the desktop entries match', () => {
  assert.deepEqual(desktopLeg('Euro-Office-DesktopEditors-9.3.10-0-windows-x64.exe', 'win32', 'x64'), {
    leg: 'windows:amd64',
    version: '9.3.10-0',
  });
  assert.deepEqual(desktopLeg('euro-office-euro-office_9.4.0-dev.42_arm64.deb', 'linux', 'arm64'), {
    leg: 'linux:arm64',
    version: '9.4.0-dev.42',
  });
  assert.deepEqual(desktopLeg('euro-office-euro-office-9.3.10-0.x86_64.rpm', 'linux', 'x64'), {
    leg: 'linux-rpm:amd64',
    version: '9.3.10-0',
  });
  assert.deepEqual(desktopLeg('euro-office-euro-office-9.4.0-dev.42.aarch64.rpm', 'linux', 'arm64'), {
    leg: 'linux-rpm:arm64',
    version: '9.4.0-dev.42',
  });
  assert.deepEqual(desktopLeg('Euro-Office.app', 'darwin', 'arm64'), { leg: 'macos:arm64', version: '' });
  const xlsx = 'opens, edits and saves a xlsx';
  const elf = 'every ELF file finds its libraries';
  // a bare OS covers both arches
  const os = [{ ...entry, check: xlsx, distros: ['windows'] }];
  assert.equal(checkIssue(xlsx, 'windows:arm64', '9.3.10-0', os)?.id, 'x');
  assert.equal(checkIssue(xlsx, 'macos:arm64', '9.3.10-0', os), undefined);
  assert.equal(checkIssue(elf, 'linux:arm64', '9.3.10-0')?.id, 'desktop-deb-gstreamer');
  assert.equal(checkIssue(elf, 'linux:amd64', '9.3.10-0'), undefined);
  // a deb entry is no rpm one
  assert.equal(checkIssue(elf, 'linux-rpm:arm64', '9.3.10-0')?.id, 'desktop-rpm-deps');
});
