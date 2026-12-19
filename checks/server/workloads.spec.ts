import { expect, test } from '@playwright/test';
import { kubectl } from '../../lib/docker';
import { convert, healthy } from '../../lib/server';

// The chart's workloads in the kind cluster: ready, and back after a restart.
// Runs after the other server checks (files run in name order, with one
// worker), as it restarts the pods they use.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  test.skip(process.env.SMOKE_TARGET !== 'helm', 'only the helm target runs a cluster');
});

interface Pod {
  metadata: { namespace: string; name: string };
  status: { phase: string; conditions?: { type: string; status: string }[] };
}

test('every pod is ready', () => {
  const pods: Pod[] = JSON.parse(kubectl('get', 'pods', '--all-namespaces', '-o', 'json')).items;
  const notReady = pods
    .filter((p) => p.status.phase !== 'Succeeded' && !p.status.conditions?.some((c) => c.type === 'Ready' && c.status === 'True'))
    .map((p) => `${p.metadata.namespace}/${p.metadata.name} ${p.status.phase}`);
  expect(notReady, 'pods not ready').toEqual([]);
});

test('docservice and converter serve again after a rollout restart', async ({ request }) => {
  test.setTimeout(600_000);
  kubectl('rollout', 'restart', 'deployment/docservice', 'deployment/converter');
  for (const d of ['docservice', 'converter']) kubectl('rollout', 'status', `deployment/${d}`, '--timeout', '5m');
  await healthy(request, process.env.SMOKE_URL!);
  await convert(request, process.env.SMOKE_URL!, 'docx', 'pdf');
});
