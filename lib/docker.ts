import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/** What a target hands to the checks: env for the workers, and how to clean up. */
export interface Target {
  env: {
    SMOKE_CONTAINER: string;
    SMOKE_URL: string;
    SMOKE_JWT_SECRET: string;
    SMOKE_FIXTURE_URL?: string;
    SMOKE_PACKAGE_VERSION?: string;
    SMOKE_WORKAROUNDS?: string;
  };
  stop(): void;
}

/** Runs docker and returns its stdout; throws with stderr on a non-zero exit. */
export function docker(...args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
}

/** Builds an image from a Dockerfile without a context, with retries: registries and package mirrors drop connections, at times for minutes. */
export function buildImage(tag: string, dockerfile: string, pauses = [60, 300]): boolean {
  const args = ['build', '-q', '--pull', '-t', tag, '-'];
  for (let attempt = 0; spawnSync('docker', args, { input: dockerfile, stdio: ['pipe', 'ignore', 'inherit'] }).status !== 0; attempt++) {
    const pause = pauses[attempt];
    if (pause === undefined) return false;
    console.log(`building ${tag} failed, trying again in ${pause} s`);
    execFileSync('sleep', [String(pause)]);
  }
  return true;
}

/** Runs kubectl against the helm target's cluster (KUBECONFIG) and returns its stdout; throws on a non-zero exit. */
export function kubectl(...args: string[]): string {
  return execFileSync('kubectl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
}

/**
 * Runs a shell script in the container, or for the helm target in a workload
 * such as deploy/converter; returns the exit code and stdout+stderr. A pod
 * runs as its image's user, so there the user is checked instead of switched.
 */
export function sh(container: string, script: string, user?: string): { code: number | null; out: string } {
  const [cmd, ...args] =
    process.env.SMOKE_TARGET === 'helm'
      ? ['kubectl', 'exec', container, '--', 'sh', '-c',
          user ? `[ "$(id -un)" = ${user} ] || { echo "runs as $(id -un), not ${user}"; exit 1; }\n${script}` : script]
      : ['docker', 'exec', ...(user ? ['-u', user] : []), container, 'sh', '-c', script];
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20 });
  return { code: r.status, out: r.stdout + r.stderr };
}

/**
 * find arguments for the files the image adds to the OS: everything outside
 * the system directories, the product wherever it lives (/var/www, /opt, ...).
 */
export const productFiles =
  'find / -xdev \\( -path /proc -o -path /sys -o -path /dev -o -path /run -o -path /tmp -o -path /etc ' +
  '-o -path /usr -o -path /lib -o -path /lib32 -o -path /lib64 -o -path /bin -o -path /sbin ' +
  '-o -path /var/lib -o -path /var/cache -o -path /var/log \\) -prune -o -type f';

export const containerName = () => `smoke-${Date.now().toString(36)}-${process.pid}`;

/** Keeps the container's logs in reports/ for a failed run, then removes the container. */
export function removeContainer(name: string): void {
  const logs = spawnSync('docker', ['logs', name], { encoding: 'utf8', maxBuffer: 64 << 20 });
  writeFileSync(`reports/${name}.log`, logs.stdout + logs.stderr);
  // the services log to files, the package target's container log is empty
  spawnSync('docker', ['cp', `${name}:/var/log`, `reports/${name}-var-log`], { stdio: 'ignore' });
  spawnSync('docker', ['rm', '-f', '-v', name], { stdio: 'ignore' });
}
