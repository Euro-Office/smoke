import { createReadStream, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import type { Target } from '../lib/docker';
import { startHelm } from './helm';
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
    else if (target === 'helm')
      started = startHelm(artifact, process.env.SMOKE_IMAGE_TAG ?? '', JSON.parse(process.env.SMOKE_HELM_SET || '[]'));
    else throw new Error(`unknown SMOKE_TARGET "${target}", run through bin/smoke.mjs`);
  } catch (e) {
    fixtures.close();
    throw e;
  }
  Object.assign(process.env, started.env);
  // the caller knows whether the artifact serves anything: guessing from a
  // silent port would let a server that never starts pass
  if (process.env.SMOKE_NO_SERVER) process.env.SMOKE_URL = '';
  return () => {
    started.stop();
    fixtures.close();
  };
}

