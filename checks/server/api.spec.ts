import { test } from '@playwright/test';
import { convert, healthy } from '../../lib/server';

// Checks against the running server. Serial: no conversion runs once the
// healthcheck failed.
test.describe.configure({ mode: 'serial' });

let url: string;
test.beforeAll(() => {
  url = process.env.SMOKE_URL ?? '';
  test.skip(!url, 'run with --no-server: file checks only');
});

test('healthcheck reports true', async ({ request }) => {
  test.setTimeout(200_000);
  await healthy(request, url);
});

const conversions = [
  ['docx', 'pdf'],
  ['xlsx', 'pdf'],
  ['pptx', 'pdf'],
  ['odt', 'pdf'],
  ['ods', 'pdf'],
  ['odp', 'pdf'],
  ['pdf', 'docx'],
];

for (const [from, to] of conversions) {
  test(`converts ${from} to ${to}`, async ({ request }) => {
    await convert(request, url, from, to);
  });
}
