import { type SpawnSyncOptions, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { docker, sh } from '../../lib/docker';

// --e2e: DocumentServer's own @smoke e2e specs (open each editor from the
// example app) against the installed package, from the commit it was built
// from. Named z-: files run in name order, so this runs after the other checks.

const REPO = 'https://github.com/Euro-Office/DocumentServer.git';

/** Runs a command and returns its output; throws with the end of it on a non-zero exit. */
function run(cmd: string, args: string[], opts: SpawnSyncOptions = {}): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited ${r.status ?? r.signal}:\n${out.slice(-3000)}`);
  return out;
}

/**
 * The DocumentServer commit or tag the package was built from: --e2e-ref,
 * else the commit NOTICE names (packages built with document-server-package
 * 83f159e or later), else the release tag of the package version. Never main.
 */
function sourceRef(container: string): string {
  if (process.env.SMOKE_E2E_REF) return process.env.SMOKE_E2E_REF;
  const notice = sh(container, 'cat /var/www/*/documentserver/NOTICE').out.match(/commit ([0-9a-f]{40}) of DocumentServer\b/);
  if (notice) return notice[1];
  const version = sh(
    container,
    'f=$(ls /pkg/*); case "$f" in *.deb) dpkg-deb -f "$f" Version;; *) rpm -qp --qf "%{VERSION}-%{RELEASE}" "$f";; esac',
  ).out.trim();
  // a release build is <version>-<number>; others (0~dev.5) have no tag of their own
  const release = version.match(/^(\d+\.\d+\.\d+)-\d+$/);
  if (!release) throw new Error(`package ${version} names no source commit and is no release: pass --e2e-ref`);
  return `v${release[1]}`;
}

test('DocumentServer @smoke e2e specs pass', async ({ request }) => {
  test.skip(!process.env.SMOKE_E2E, 'run with --e2e');
  test.setTimeout(20 * 60_000);
  const container = process.env.SMOKE_CONTAINER!;
  // systemd.spec.ts restarts the container, which can move the published port
  const url = `http://${docker('port', container, '80/tcp').split('\n')[0].trim()}`;

  const ref = sourceRef(container);
  test.info().annotations.push({ type: 'DocumentServer ref', description: ref });
  const dir = join(tmpdir(), `smoke-e2e-${ref.replace(/[^\w.-]/g, '-')}`);
  const e2e = join(dir, 'e2e');

  await test.step(`check out e2e/ of DocumentServer ${ref}`, () => {
    if (existsSync(join(e2e, 'node_modules'))) return; // an earlier local run
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const git = (...args: string[]) => run('git', ['-C', dir, ...args]);
    git('init', '-q');
    git('sparse-checkout', 'set', 'e2e');
    git('fetch', '-q', '--depth', '1', REPO, ref);
    git('checkout', '-q', 'FETCH_HEAD');
    run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: e2e });
  });

  // its own Playwright's Chromium; a no-op when cached
  await test.step('install Chromium', () => run('npx', ['playwright', 'install', 'chromium'], { cwd: e2e }));

  await test.step('enable the example app', async () => {
    // docs/installation/example.md of Euro-Office/documentation. The server
    // fetches files and posts callbacks from inside the container, where
    // nginx listens on 80: localhost works there.
    const config = JSON.parse(sh(container, 'cat /etc/*/documentserver/local.json').out);
    const example = JSON.stringify({
      server: {
        siteUrl: '/',
        exampleUrl: 'http://localhost/example',
        token: { enable: true, secret: config.services.CoAuthoring.secret.browser.string, authorizationHeader: 'Authorization' },
      },
    });
    const enable = sh(
      container,
      `d=$(dirname "$(dirname "$(ls /etc/*/documentserver/local.json)")")/documentserver-example && printf '%s' '${example}' > "$d/local.json" &&
       systemctl enable -q ds-example && systemctl restart ds-example`,
    );
    expect(enable.code, enable.out).toBe(0);
    await expect
      .poll(async () => (await request.get(`${url}/example/`).catch(() => null))?.status(), {
        message: 'GET /example/',
        timeout: 120_000,
        intervals: [2_000],
      })
      .toBe(200);
  });

  const reports = resolve('reports/e2e');
  mkdirSync(reports, { recursive: true });
  // a clean environment: this worker's Playwright variables would confuse the inner run
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(TEST_|PW_|PLAYWRIGHT_)/.test(k) && k !== 'NODE_OPTIONS'),
  );
  const r = spawnSync(
    'npx',
    ['playwright', 'test', '-c', 'frontend/playwright.config.ts', '--grep', '@smoke', '--reporter', 'list,junit,html', '--output', join(reports, 'test-results')],
    {
      cwd: e2e,
      encoding: 'utf8',
      maxBuffer: 64 << 20,
      timeout: 15 * 60_000,
      env: {
        ...env,
        E2E_BASE_URL: url,
        FORCE_COLOR: '0',
        PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(reports, 'junit.xml'),
        PLAYWRIGHT_HTML_OUTPUT_DIR: join(reports, 'html'),
        PLAYWRIGHT_HTML_OPEN: 'never',
      },
    },
  );
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  writeFileSync(join(reports, 'output.txt'), output);
  await test.info().attach('e2e output', { path: join(reports, 'output.txt'), contentType: 'text/plain' });
  expect(r.status, `e2e @smoke specs of DocumentServer ${ref} (reports/e2e/):\n${output.slice(-4000)}`).toBe(0);
});
