import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/** What a target hands to the checks: env for the workers, and how to clean up. */
export interface Target {
  env: { SMOKE_CONTAINER: string; SMOKE_URL: string; SMOKE_JWT_SECRET: string };
  stop(): void;
}

/** Runs docker and returns its stdout; throws with stderr on a non-zero exit. */
export function docker(...args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
}

/** Runs a shell script in the container; returns the exit code and stdout+stderr. */
export function sh(container: string, script: string, user?: string): { code: number | null; out: string } {
  const r = spawnSync('docker', ['exec', ...(user ? ['-u', user] : []), container, 'sh', '-c', script], {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

/** The install root of the server, e.g. /var/www/euro-office/documentserver (the brand decides the middle part). */
export function serverRoot(container: string): string {
  const { code, out } = sh(container, 'ls -d /var/www/*/documentserver');
  if (code !== 0) throw new Error(`no /var/www/*/documentserver in ${container}: ${out}`);
  return out.trim().split('\n')[0];
}

export const containerName = () => `smoke-${Date.now().toString(36)}-${process.pid}`;

/** Keeps the container's logs in reports/ for a failed run, then removes the container. */
export function removeContainer(name: string): void {
  const logs = spawnSync('docker', ['logs', name], { encoding: 'utf8', maxBuffer: 64 << 20 });
  writeFileSync(`reports/${name}.log`, logs.stdout + logs.stderr);
  // the services log to files, the package target's container log is empty
  spawnSync('docker', ['cp', `${name}:/var/log`, `reports/${name}-var-log`], { stdio: 'ignore' });
  spawnSync('docker', ['rm', '-f', '-v', name], { stdio: 'ignore' });
}
