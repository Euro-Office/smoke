import { randomBytes } from 'node:crypto';
import { type Target, containerName, docker, removeContainer } from '../lib/docker';

/**
 * Starts a Docker image. The standalone image runs as is and gets every check.
 * Other images that ship the converter (cluster-docs) only get the static
 * checks: their services need a database, a broker and redis around them.
 */
export function startImage(ref: string): Target {
  try {
    docker('image', 'inspect', ref);
  } catch {
    docker('pull', '-q', ref);
  }
  const standalone = docker('image', 'inspect', '-f', '{{json .Config.Entrypoint}}', ref).trim() === '["/entrypoint.sh"]';
  const name = containerName();
  const secret = randomBytes(16).toString('hex');
  const args = ['run', '-d', '--name', name, '--memory', '4g', '--add-host', 'host.docker.internal:host-gateway'];
  if (standalone) {
    args.push('-p', '127.0.0.1::80', '-e', `JWT_SECRET=${secret}`, '-e', 'ALLOW_PRIVATE_IP_ADDRESS=true');
    // keeps the container up when the entrypoint dies, so the static checks
    // still run and say why
    args.push('--entrypoint', 'sh', ref, '-c', '/entrypoint.sh; sleep infinity');
  } else {
    console.log(`${ref} is not the standalone image: static checks only`);
    args.push('--entrypoint', 'sleep', ref, 'infinity');
  }
  try {
    docker(...args);
    return {
      env: {
        SMOKE_CONTAINER: name,
        SMOKE_URL: standalone ? `http://${docker('port', name, '80/tcp').split('\n')[0].trim()}` : '',
        SMOKE_JWT_SECRET: secret,
      },
      stop: () => removeContainer(name),
    };
  } catch (e) {
    removeContainer(name);
    throw e;
  }
}
