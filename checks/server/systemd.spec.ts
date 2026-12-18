import { expect, test } from '@playwright/test';
import { docker, sh } from '../../lib/docker';
import { convert, healthy, knownIssue } from '../../lib/server';

// How the packaged services behave under systemd: enabled, ordered after what
// they need, restarted after a crash, recovering from their backends and from
// a reboot. Serial: each step leaves the server running for the next one.
// Runs after api.spec.ts and static.spec.ts (files run in name order, with one
// worker), as it kills services and restarts the container.
test.describe.configure({ mode: 'serial' });

let container: string;
let url: string;
let services: string[]; // the ds-* units the package enabled
let backends: string[]; // database, broker, redis and nginx units on this host

test.beforeAll(() => {
  test.skip(process.env.SMOKE_TARGET !== 'package', 'only packages install systemd units');
  container = process.env.SMOKE_CONTAINER!;
  url = process.env.SMOKE_URL!;
  const units = (pattern: string) =>
    sh(container, `systemctl list-unit-files --no-legend --type=service ${pattern} | cut -d' ' -f1`)
      .out.split('\n')
      .filter((u) => u.endsWith('.service'))
      .map((u) => u.replace(/\.service$/, ''));
  services = units("--state=enabled 'ds-*'");
  // enabled ones only: valkey@default is an instance of a template, and Fedora also has the template
  backends = ['postgresql', 'rabbitmq-server', 'redis-server', 'valkey', 'valkey@default', 'nginx'].filter(
    (u) => sh(container, `systemctl is-enabled ${u}`).code === 0,
  );
});

test('the services are enabled and running', () => {
  expect(services).toEqual(expect.arrayContaining(['ds-docservice', 'ds-converter']));
  expect(backends.length, 'database, broker, redis and nginx units').toBe(4);
  const state = sh(container, [...services, ...backends].map((u) => `echo "${u} $(systemctl is-enabled ${u}) $(systemctl is-active ${u})"`).join('; ')).out;
  const wrong = state.split('\n').filter((l) => l && !l.endsWith(' enabled active'));
  expect(wrong, 'units not enabled and active').toEqual([]);
});

test('nginx serves the server without manual edits', () => {
  test.skip(sh(container, 'test -f /etc/nginx/nginx.conf.packaged').code !== 0, 'the install docs edit no nginx file here');
  test.fail(!!knownIssue, `known issue: ${knownIssue}`);
  // the nginx.conf the package left, before the install docs' edits, for one request
  const { out } = sh(
    container,
    `cd /etc/nginx && cp nginx.conf nginx.conf.documented && cp nginx.conf.packaged nginx.conf && systemctl reload nginx && sleep 2
     curl -s http://127.0.0.1/healthcheck
     cp nginx.conf.documented nginx.conf && systemctl reload nginx`,
  );
  expect(out.trim(), 'GET /healthcheck with the packaged nginx.conf').toBe('true');
});

test('the services start after the database, broker and redis', () => {
  // Restart=always covers a slow backend at boot, so this is a known gap, not an outage.
  // Remove the marker once the units order themselves after their backends.
  test.fail(true, 'ds-docservice and ds-converter are ordered after redis-server.service only');
  const needed = backends.filter((u) => u !== 'nginx').map((u) => `${u}.service`);
  const missing = ['ds-docservice', 'ds-converter'].flatMap((unit) => {
    const after = sh(container, `systemctl show -p After --value ${unit}`).out.split(/\s+/);
    return needed.filter((u) => !after.includes(u)).map((u) => `${unit} is not ordered after ${u}`);
  });
  expect(missing).toEqual([]);
});

for (const unit of ['ds-converter', 'ds-docservice']) {
  test(`systemd restarts ${unit} after it is killed`, async ({ request }) => {
    test.setTimeout(300_000);
    const pid = () => sh(container, `systemctl show -p MainPID --value ${unit}`).out.trim();
    const before = pid();
    expect(before, `a running ${unit}`).not.toMatch(/^0?$/);
    sh(container, `kill -9 ${before}`);
    // RestartSec=30 in the units
    await expect.poll(pid, { message: `a new ${unit} process`, timeout: 120_000, intervals: [2_000] }).not.toMatch(
      new RegExp(`^(0|${before})?$`),
    );
    await healthy(request, url);
    await convert(request, url, 'docx', 'pdf');
  });
}

test('the server recovers when the database and broker restart', async ({ request }) => {
  test.setTimeout(300_000);
  const restart = backends.filter((u) => u === 'postgresql' || u === 'rabbitmq-server');
  expect(sh(container, `systemctl restart ${restart.join(' ')}`).code).toBe(0);
  await healthy(request, url);
  await expect(() => convert(request, url, 'docx', 'pdf')).toPass({ timeout: 120_000, intervals: [5_000] });
});

test('everything comes back after a container restart', async ({ request }) => {
  test.setTimeout(400_000);
  docker('restart', container);
  // the published port may change
  const restarted = `http://${docker('port', container, '80/tcp').split('\n')[0].trim()}`;
  await healthy(request, restarted, 300_000);
  await expect(() => convert(request, restarted, 'docx', 'pdf')).toPass({ timeout: 120_000, intervals: [5_000] });
});
