// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellOf, status } from './matrix.mjs';

test('maps the job names of documentserver.yml to badge cells', () => {
  assert.equal(cellOf('packages-amd64 (supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64');
  assert.equal(
    cellOf('packages-arm64 (candidate registry.suse.com/bci/bci-base:16.0) / smoke'),
    'package-registry.suse.com-bci-bci-base-16.0-arm64',
  );
  assert.equal(cellOf('nightly (cluster-docs amd64) / smoke'), 'image-cluster-docs-amd64');
  assert.equal(cellOf('helm-nightly / smoke'), 'helm-docs-amd64');
  assert.equal(cellOf('helm / smoke'), undefined);
  assert.equal(cellOf('release'), undefined);
});

test('rates a leg: clean, known issue, failing, or did not run', () => {
  assert.deepEqual(status('success', false), ['passing', 'brightgreen']);
  assert.deepEqual(status('success', true), ['known issue', 'yellow']);
  assert.deepEqual(status('failure', true), ['failing', 'red']);
  assert.deepEqual(status('timed_out'), ['failing', 'red']);
  assert.deepEqual(status('cancelled'), ['unknown', 'lightgrey']);
  assert.deepEqual(status(), ['unknown', 'lightgrey']);
});
