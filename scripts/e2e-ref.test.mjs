// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourceRef } from '../lib/e2e-ref.ts';

const sha = 'c384e055684b96f27032ca210d2873b111272b6d';
const notice = `The complete corresponding source code of this version, 9.4.0-0~dev.5, is
commit ${sha} of DocumentServer:
https://github.com/Euro-Office/DocumentServer/tree/${sha}`;

test('picks the e2e ref: given, NOTICE commit, release tag', () => {
  assert.equal(sourceRef('v9.3.8', notice, '9.3.9-0'), 'v9.3.8');
  assert.equal(sourceRef('', notice, '9.4.0-0~dev.5'), sha);
  assert.equal(sourceRef('', 'The complete corresponding source code is available at:', '9.3.9-0'), 'v9.3.9');
});

test('fails instead of falling back to main', () => {
  assert.throws(() => sourceRef('', '', '9.4.0-0~dev.5'), /pass --e2e-ref/);
  assert.throws(() => sourceRef('', '', ''), /pass --e2e-ref/);
});
