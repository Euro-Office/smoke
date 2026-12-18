// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellOf } from './matrix.mjs';

test('maps the job names of documentserver.yml to badge cells', () => {
  assert.equal(cellOf('packages-amd64 (supported ubuntu:24.04) / smoke'), 'package-ubuntu-24.04-amd64');
  assert.equal(
    cellOf('packages-arm64 (candidate registry.suse.com/bci/bci-base:16.0) / smoke'),
    'package-registry.suse.com-bci-bci-base-16.0-arm64',
  );
  assert.equal(cellOf('nightly (cluster-docs amd64) / smoke'), 'image-cluster-docs-amd64');
  assert.equal(cellOf('release'), undefined);
});
