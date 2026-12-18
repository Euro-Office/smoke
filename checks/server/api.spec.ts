import { expect, test } from '@playwright/test';
import { sign } from '../../lib/jwt';

// Checks against the running server. Serial: no conversion runs once the
// healthcheck failed.
test.describe.configure({ mode: 'serial' });

let url: string;
test.beforeAll(() => {
  url = process.env.SMOKE_URL ?? '';
  test.skip(!url, 'nothing answers HTTP on port 80, file checks only');
});

test('healthcheck reports true', async ({ request }) => {
  test.setTimeout(200_000);
  // 200 with "false" when a backend (database, broker) is down
  await expect
    .poll(async () => (await request.get(`${url}/healthcheck`).catch(() => null))?.text(), {
      message: 'GET /healthcheck',
      timeout: 180_000,
      intervals: [2_000],
    })
    .toBe('true');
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
// the first bytes of a PDF, and of a zip (docx)
const magic: Record<string, string> = { pdf: '%PDF', docx: 'PK\x03\x04' };

for (const [from, to] of conversions) {
  test(`converts ${from} to ${to}`, async ({ request }) => {
    const params = {
      async: false,
      filetype: from,
      key: `smoke-${from}-${to}-${Date.now()}`,
      outputtype: to,
      title: `fixture.${from}`,
      url: `${process.env.SMOKE_FIXTURE_URL}/fixture.${from}`,
    };
    const res = await request.post(`${url}/converter`, {
      data: params,
      headers: { Accept: 'application/json', Authorization: `Bearer ${sign(params, process.env.SMOKE_JWT_SECRET!)}` },
    });
    expect(res.status(), await res.text()).toBe(200);
    const result = await res.json();
    expect(result, JSON.stringify(result)).toMatchObject({ endConvert: true });

    const file = await request.get(result.fileUrl);
    expect(file.status()).toBe(200);
    const body = await file.body();
    expect(body.subarray(0, 4).toString('latin1'), `start of the ${to}`).toBe(magic[to]);
  });
}
