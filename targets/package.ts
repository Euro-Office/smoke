import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { type Target, containerName, docker, removeContainer, sh } from '../lib/docker';

// The distro with systemd added, which runs as PID 1 like on a real host.
// Docker's Debian and Ubuntu images forbid starting services (policy-rc.d).
const systemdImage = (distro: string) => `FROM ${distro}
RUN if command -v apt-get >/dev/null; then \\
      apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends systemd systemd-sysv procps && \\
      rm -rf /var/lib/apt/lists/* /usr/sbin/policy-rc.d; \\
    elif command -v zypper >/dev/null; then zypper -nq install systemd procps curl && zypper -n clean -a; \\
    else dnf install -yq systemd procps-ng && dnf clean all; fi
STOPSIGNAL SIGRTMIN+3
CMD ["/lib/systemd/systemd"]
`;

/**
 * Installs a .deb or .rpm in a distro container that runs systemd, the way
 * the install docs describe (see package-install.sh), and lets the units
 * start the services. A URL is downloaded first.
 */
export function startPackage(artifact: string, distro: string): Target {
  const isUrl = /^https?:\/\//.test(artifact);
  const file = isUrl ? join(tmpdir(), `smoke-${process.pid}-${basename(new URL(artifact).pathname)}`) : artifact;
  const pkg = `/pkg/${basename(file)}`;
  const name = containerName();
  const image = `smoke-systemd:${name}`;
  const stop = () => {
    removeContainer(name);
    spawnSync('docker', ['rmi', image], { stdio: 'ignore' });
    if (isUrl) rmSync(file, { force: true });
  };
  try {
    if (isUrl) {
      const curl = spawnSync('curl', ['-fsSL', '--retry', '3', '-o', file, artifact], { stdio: 'inherit' });
      if (curl.status !== 0) throw new Error(`downloading ${artifact} failed`);
    }
    const build = spawnSync('docker', ['build', '-q', '--pull', '-t', image, '-'], { input: systemdImage(distro), stdio: ['pipe', 'ignore', 'inherit'] });
    if (build.status !== 0) throw new Error(`adding systemd to ${distro} failed`);
    docker(
      'run', '-d', '--name', name, '--memory', '4g',
      // systemd needs a writable cgroup tree and a tmpfs /run
      '--privileged', '--cgroupns=host', '-v', '/sys/fs/cgroup:/sys/fs/cgroup:rw',
      '--tmpfs', '/run', '--tmpfs', '/run/lock',
      '--add-host', 'host.docker.internal:host-gateway',
      '-p', '127.0.0.1::80',
      '-v', `${file}:${pkg}:ro`,
      image,
    );
    // "degraded" (a unit failed) still counts as booted; the bus is there a moment after the start
    const boot = sh(
      name,
      'for i in $(seq 60); do s=$(systemctl is-system-running --wait 2>&1); case "$s" in *running*|*degraded*) break;; esac; sleep 1; done; echo "$s"',
    );
    if (!/running|degraded/.test(boot.out)) throw new Error(`systemd did not start in ${distro}: ${boot.out}`);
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
