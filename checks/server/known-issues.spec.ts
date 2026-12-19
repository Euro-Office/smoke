import { expect, test } from '@playwright/test';
import { FIXED } from '../../lib/known-check';
import { type Workaround, seeAlso } from '../../lib/known-issues';

// The workarounds of known-issues.json the package install needed (see
// package.ts): each one an expected failure while the package still declares
// the dependency, so the leg shows as "known issue". A release that no longer
// needs one, or a nightly before fixedIn, passes with a reminder to set
// fixedIn or drop the entry (also "known issue").

const known: Workaround[] = JSON.parse(process.env.SMOKE_WORKAROUNDS || '[]');

for (const k of known) {
  if (k.state === 'apply') {
    test(`known issue ${k.id}: installed with ${k.workaround}`, () => {
      test.fail(true, `known issue: ${seeAlso(k.issue)}`);
      expect(k.still, `dependencies the package still declares, see ${seeAlso(k.issue)}`).toEqual([]);
    });
  } else {
    test(`known issue ${k.id} no longer shows: set fixedIn or remove the entry`, () => {
      test.info().annotations.push({
        type: FIXED,
        description: `${k.id}: ${process.env.SMOKE_PACKAGE_VERSION} installs without ${k.workaround}: set fixedIn or remove the entry from known-issues.json (${seeAlso(k.issue)})`,
      });
    });
  }
}
