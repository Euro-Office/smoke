import { randomBytes } from 'node:crypto';
import { type Target, containerName, docker, removeContainer } from '../lib/docker';

/**
 * Starts a Docker image as it is, with port 80 published. Whether it serves
 * anything there decides in global setup which checks run: images without a
 * server of their own, such as cluster-docs, get the file checks only.
 */
export function startImage(ref: string): Target {
  try {
    docker('image', 'inspect', ref);
  } catch {
    docker('pull', '-q', ref);
  }
  const config = JSON.parse(docker('image', 'inspect', '-f', '{{json .Config}}', ref));
  const command: string[] = [...(config.Entrypoint ?? []), ...(config.Cmd ?? [])];
  const name = containerName();
  const secret = randomBytes(16).toString('hex');
  try {
    docker(
      'run', '-d', '--name', name, '--memory', '4g',
      '--add-host', 'host.docker.internal:host-gateway',
      '-p', '127.0.0.1::80',
      '-e', `JWT_SECRET=${secret}`, '-e', 'ALLOW_PRIVATE_IP_ADDRESS=true',
      // the image's own command, then a sleep: when the command dies, the
      // container stays up for the file checks and the logs say why
      '--entrypoint', 'sh', ref, '-c', '"$@"; sleep infinity', 'sh', ...command,
    );
    return {
      env: {
        SMOKE_CONTAINER: name,
        SMOKE_URL: `http://${docker('port', name, '80/tcp').split('\n')[0].trim()}`,
        SMOKE_JWT_SECRET: secret,
      },
      stop: () => removeContainer(name),
    };
  } catch (e) {
    removeContainer(name);
    throw e;
  }
}
