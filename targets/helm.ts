import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Target, containerName, docker, kubectl } from '../lib/docker';

const bitnami = 'https://charts.bitnami.com/bitnami';
// the documentserver service's node port, published on a free host port
const nodePort = 30888;
const kindConfig = `kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
    extraPortMappings:
      - { containerPort: ${nodePort}, hostPort: 0, listenAddress: 127.0.0.1 }
`;

const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' });

/**
 * Creates a one-node kind cluster, installs the backends the chart's README
 * lists (NFS provisioner, RabbitMQ, PostgreSQL; Redis only serves non-default
 * storage modes) its documented way, then the chart with the given image tag.
 * The checks reach the documentserver service on a node port and run the file
 * checks in the converter pod.
 */
export function startHelm(chart: string, imageTag: string, sets: string[]): Target {
  const name = containerName();
  const node = `${name}-control-plane`;
  const dir = mkdtempSync(join(tmpdir(), 'smoke-helm-'));
  const kubeconfig = join(dir, 'kubeconfig');
  const config = join(dir, 'kind.yaml');
  writeFileSync(config, kindConfig);
  // for kind, helm and kubectl, here and in the checks (workers inherit it)
  process.env.KUBECONFIG = kubeconfig;
  const stop = () => {
    spawnSync('kind', ['export', 'logs', `reports/${name}`, '--name', name], { stdio: 'ignore' });
    spawnSync('kind', ['delete', 'cluster', '--name', name], { stdio: 'inherit' });
    rmSync(dir, { recursive: true, force: true });
  };
  try {
    run('kind', 'create', 'cluster', '--name', name, '--config', config, '--wait', '3m');
    // like the other targets' --memory 4g, with room for the backends
    docker('update', '--memory', '6g', '--memory-swap', '6g', node);

    run('helm', 'install', 'nfs-server', 'nfs-server-provisioner',
      '--repo', 'https://kubernetes-sigs.github.io/nfs-ganesha-server-and-external-provisioner',
      '--set', 'persistence.enabled=true', '--set', 'persistence.storageClass=standard', '--set', 'persistence.size=10Gi');
    run('helm', 'install', 'rabbitmq', 'rabbitmq', '--repo', bitnami, '--version', '16.0.14',
      '--set', 'persistence.storageClass=standard', '--set', 'resourcesPreset=none',
      '--set', 'image.repository=bitnamilegacy/rabbitmq', '--set', 'image.tag=4.1.3-debian-12-r1',
      '--set', 'global.security.allowInsecureImages=true', '--set', 'metrics.enabled=false');
    run('helm', 'install', 'postgresql', 'postgresql', '--repo', bitnami, '--version', '16.7.27',
      '--set', 'auth.database=postgres', '--set', 'primary.persistence.storageClass=standard',
      '--set', 'primary.persistence.size=2Gi', '--set', 'primary.resourcesPreset=none',
      '--set', 'image.repository=bitnamilegacy/postgresql', '--set', 'image.tag=17.6.0-debian-12-r2',
      '--set', 'global.security.allowInsecureImages=true', '--set', 'metrics.enabled=false');
    // the chart's pre-install job needs the database
    run('kubectl', 'wait', 'statefulset', '--all', '--for', 'jsonpath={.status.readyReplicas}=1', '--timeout', '10m');

    const secret = randomBytes(16).toString('hex');
    const values = [
      ...(imageTag ? [`images.tag=${imageTag}`] : []),
      `jwt.secret=${secret}`,
      // the fixtures come from this process, on a private address
      'requestFilteringAgent.allowPrivateIPAddress=true',
      'service.type=NodePort',
      ...sets,
    ].flatMap((v) => ['--set', v]);
    // The chart's images first, with retries: pulling the 1 GB image over a
    // slow or flaky line (Docker Desktop's DNS) outlasts the deployments'
    // progress deadline, and the install fails on that alone
    const manifests = execFileSync('helm', ['template', 'documentserver', chart, ...values], { encoding: 'utf8' });
    for (const image of new Set(manifests.match(/(?<=image: )\S+/g))) {
      for (let attempt = 1; spawnSync('docker', ['exec', node, 'crictl', 'pull', image.replaceAll('"', '')], { stdio: 'inherit' }).status !== 0; attempt++) {
        if (attempt === 3) throw new Error(`pulling ${image} failed`);
        execFileSync('sleep', ['10']);
      }
    }
    run('helm', 'install', 'documentserver', chart, '--wait', '--timeout', '15m', ...values);
    // the chart has no value for the node port
    kubectl('patch', 'service', 'documentserver', '-p', JSON.stringify({ spec: { ports: [{ port: 8888, nodePort }] } }));

    // the pods reach this host as host.docker.internal on Docker Desktop, at the network's gateway elsewhere
    const host =
      inNode(node, 'getent ahostsv4 host.docker.internal').split(/\s/)[0] ||
      JSON.parse(docker('network', 'inspect', 'kind', '-f', '{{json .IPAM.Config}}')).find((c: { Gateway?: string }) =>
        c.Gateway?.includes('.'),
      )?.Gateway;
    if (!host) throw new Error('no address of this host that the pods reach: no host.docker.internal, no IPv4 gateway on the kind network');
    const fixtures = new URL(process.env.SMOKE_FIXTURE_URL!);
    fixtures.hostname = host;
    return {
      env: {
        SMOKE_CONTAINER: 'deploy/converter',
        SMOKE_URL: `http://${docker('port', node, `${nodePort}/tcp`).split('\n')[0].trim()}`,
        SMOKE_JWT_SECRET: secret,
        SMOKE_FIXTURE_URL: fixtures.origin,
      },
      stop,
    };
  } catch (e) {
    stop();
    throw e;
  }
}

/** stdout of a command in the kind node container, empty when it fails. */
function inNode(node: string, command: string): string {
  return spawnSync('docker', ['exec', node, 'sh', '-c', command], { encoding: 'utf8' }).stdout ?? '';
}
