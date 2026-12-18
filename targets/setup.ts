import { createReadStream, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import type { Target } from '../lib/docker';
import { startImage } from './image';
import { startPackage } from './package';

/**
 * Playwright global setup: serves the fixtures to the container, brings up the
 * target named by SMOKE_TARGET and passes its endpoint to the checks in env.
 * The returned function is the teardown.
 */
export default async function setup() {
  const { SMOKE_TARGET: target, SMOKE_ARTIFACT: artifact = '', SMOKE_DISTRO: distro = '' } = process.env;
  mkdirSync('reports', { recursive: true });

  // The server fetches its input by URL, so the fixtures need an address the
  // container can reach: this process, through the host gateway.
  const fixtures = createServer((req, res) => {
    const file = join(import.meta.dirname, '../fixtures', basename(new URL(req.url ?? '/', 'http://x').pathname));
    createReadStream(file)
      .on('error', () => res.writeHead(404).end())
      .pipe(res);
  });
  await new Promise<void>((resolve) => fixtures.listen(0, '0.0.0.0', resolve));
  process.env.SMOKE_FIXTURE_URL = `http://host.docker.internal:${(fixtures.address() as AddressInfo).port}`;

  let started: Target;
  try {
    if (target === 'image') started = startImage(artifact);
    else if (target === 'package') started = startPackage(artifact, distro);
    else throw new Error(`unknown SMOKE_TARGET "${target}", run through bin/smoke.mjs`);
  } catch (e) {
    fixtures.close();
    throw e;
  }
  Object.assign(process.env, started.env);
  if (!(await answersHttp(started.env.SMOKE_URL))) {
    console.log(`Nothing answers HTTP on port 80 after ${LISTEN_TIMEOUT / 1000} s: file checks only`);
    process.env.SMOKE_URL = '';
  }
  return () => {
    started.stop();
    fixtures.close();
  };
}

// A server's web front answers within this, even while the services behind it
// still start (502). An image without a server, such as cluster-docs, never does.
const LISTEN_TIMEOUT = 120_000;

async function answersHttp(url: string): Promise<boolean> {
  for (const end = Date.now() + LISTEN_TIMEOUT; Date.now() < end; ) {
    try {
      await fetch(`${url}/healthcheck`, { signal: AbortSignal.timeout(5_000) });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  return false;
}
