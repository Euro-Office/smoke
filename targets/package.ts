import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { type Target, containerName, docker, removeContainer, sh } from '../lib/docker';

/**
 * Installs a .deb or .rpm in a plain distro container and starts the server
 * there, see package-install.sh. A URL is downloaded first.
 */
export function startPackage(artifact: string, distro: string): Target {
  const isUrl = /^https?:\/\//.test(artifact);
  const file = isUrl ? join(tmpdir(), `smoke-${process.pid}-${basename(new URL(artifact).pathname)}`) : artifact;
  const pkg = `/tmp/${basename(file)}`;
  const name = containerName();
  const stop = () => {
    removeContainer(name);
    if (isUrl) rmSync(file, { force: true });
  };
  try {
    if (isUrl) {
      const curl = spawnSync('curl', ['-fsSL', '--retry', '3', '-o', file, artifact], { stdio: 'inherit' });
      if (curl.status !== 0) throw new Error(`downloading ${artifact} failed`);
    }
    docker('pull', '-q', distro);
    docker(
      'run', '-d', '--name', name, '--memory', '4g',
      '--add-host', 'host.docker.internal:host-gateway',
      '-p', '127.0.0.1::80',
      '-v', `${file}:${pkg}:ro`,
      distro, 'sleep', 'infinity',
    );
    // as an argument: on stdin, the first command that reads stdin eats the rest of the script
    const script = readFileSync(join(import.meta.dirname, 'package-install.sh'), 'utf8');
    const install = spawnSync('docker', ['exec', '-e', `PKG=${pkg}`, name, 'bash', '-c', script], { stdio: 'inherit' });
    if (install.status !== 0) throw new Error(`installing ${basename(file)} on ${distro} failed, see the output above`);
    const config = JSON.parse(sh(name, 'cat /etc/*/documentserver/local.json').out);
    return {
      env: {
        SMOKE_CONTAINER: name,
        SMOKE_URL: `http://${docker('port', name, '80/tcp').split('\n')[0].trim()}`,
        SMOKE_JWT_SECRET: config.services.CoAuthoring.secret.inbox.string,
      },
      stop,
    };
  } catch (e) {
    stop();
    throw e;
  }
}
