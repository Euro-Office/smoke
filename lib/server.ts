import { type APIRequestContext, expect } from '@playwright/test';
import { sign } from './jwt';

// the first bytes of a PDF, and of a zip (docx)
const magic: Record<string, string> = { pdf: '%PDF', docx: 'PK\x03\x04' };

/** Waits until /healthcheck answers "true"; it answers "false" with 200 when the database or broker is down. */
export async function healthy(request: APIRequestContext, url: string, timeout = 180_000): Promise<void> {
  await expect
    .poll(async () => (await request.get(`${url}/healthcheck`).catch(() => null))?.text(), {
      message: 'GET /healthcheck',
      timeout,
      intervals: [2_000],
    })
    .toBe('true');
}

/** Converts fixtures/fixture.<from> through the conversion API and checks the result's first bytes. */
export async function convert(request: APIRequestContext, url: string, from: string, to: string): Promise<void> {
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
  expect((await file.body()).subarray(0, 4).toString('latin1'), `start of the ${to}`).toBe(magic[to]);
}

