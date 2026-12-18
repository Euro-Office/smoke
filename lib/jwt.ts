import { createHmac } from 'node:crypto';

const b64 = (s: string) => Buffer.from(s).toString('base64url');

/** HS256 token, what the server expects with JWT enabled. */
export function sign(payload: object, secret: string): string {
  const data = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(payload))}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}
