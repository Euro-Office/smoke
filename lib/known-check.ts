import { type TestInfo, test } from '@playwright/test';
import { checkIssue, seeAlso } from './known-issues';

/** Annotation of a known issue that no longer shows: smoke.yml reports it as a warning, the badge turns yellow. */
export const FIXED = 'known issue fixed';

const lookup = (title: string) => {
  const version = process.env.SMOKE_PACKAGE_VERSION ?? '';
  return { version, k: checkIssue(title, process.env.SMOKE_DISTRO ?? '', version) };
};

/** Marks the running test as the check of a known-issues.json entry: an expected failure until its fixedIn version. */
export function known() {
  const { k } = lookup(test.info().title);
  if (k && !k.fixed) test.fail(true, `known issue: ${seeAlso(k.issue)}`);
}

/**
 * afterEach: a known issue check that passes is no failure but a reminder.
 * Before fixedIn on any package (main may have the fix first); from fixedIn
 * on only on releases, as nightlies past fixedIn tell nothing new.
 */
export function remindFixed({}, info: TestInfo) {
  const { k, version } = lookup(info.title);
  if (!k || info.status !== 'passed') return;
  if (k.fixed && !k.stale) return;
  info.expectedStatus = 'passed';
  info.annotations.push({
    type: FIXED,
    description: `${k.id} passes with ${version}: set fixedIn or remove the entry from known-issues.json (${seeAlso(k.issue)})`,
  });
}
