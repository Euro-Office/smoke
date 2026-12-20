#!/usr/bin/env node
// Brings up one artifact (the target) and runs the shared checks against it.
// Arguments after "--" go to Playwright, e.g. -- --grep ldd
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const usage = `Usage:
  smoke image   --artifact <image ref> [--no-server] [-- <playwright args>]
  smoke package --artifact <path or URL of a .deb/.rpm> --distro <image, e.g. ubuntu:24.04>
                [--e2e [--e2e-ref <DocumentServer commit or tag>]] [-- <playwright args>]
  smoke desktop --artifact <path or URL of the .dmg/.exe/.deb for this OS> [--signed] [-- <playwright args>]
  smoke desktop --artifact <path or URL of an .rpm> --distro <dnf image, e.g. fedora:44> [--signed] [-- <playwright args>]
  smoke helm    --artifact <chart: oci://..., .tgz URL or path> [--image-tag <tag>] [--set <key=value> ...] [-- <playwright args>]`;

const argv = process.argv.slice(2);
const dashes = argv.indexOf('--');
const own = dashes === -1 ? argv : argv.slice(0, dashes);
const passThrough = dashes === -1 ? [] : argv.slice(dashes + 1);

let parsed;
try {
  parsed = parseArgs({
    args: own,
    allowPositionals: true,
    options: {
      artifact: { type: 'string' },
      distro: { type: 'string' },
      // the artifact serves nothing on port 80 (cluster-docs): skip the server checks
      'no-server': { type: 'boolean' },
      // package: also run DocumentServer's @smoke e2e specs from the package's source commit
      e2e: { type: 'boolean' },
      'e2e-ref': { type: 'string' },
      // desktop: the brand is signed (and notarized on macOS), fail if not
      signed: { type: 'boolean' },
      // helm: the images' tag (images.tag), and more chart values
      'image-tag': { type: 'string' },
      set: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(`${e.message}\n\n${usage}`);
  process.exit(2);
}
const { values, positionals } = parsed;
const [target] = positionals;
const valid =
  positionals.length === 1 &&
  values.artifact &&
  (target === 'image' || target === 'desktop' || target === 'helm' || (target === 'package' && values.distro)) &&
  (target === 'package' || (!values.e2e && !values['e2e-ref'])) &&
  (target === 'helm' || (!values['image-tag'] && !values.set)) &&
  (values.e2e || !values['e2e-ref']);
if (values.help || !valid) {
  console.error(usage);
  process.exit(values.help ? 0 : 2);
}

const root = fileURLToPath(new URL('..', import.meta.url));
// a package or chart path is relative to where smoke was called, not to this repo
const artifact =
  target !== 'image' && !/^(https?|oci):\/\//.test(values.artifact) ? resolve(values.artifact) : values.artifact;

// desktop in a distro container: the same target inside it, see targets/desktop-container.sh
if (target === 'desktop' && values.distro) {
  const mounts = [`${root}:${root}`, ...(artifact.startsWith('/') ? [`${artifact}:${artifact}:ro`] : [])].flatMap((m) => ['-v', m]);
  const result = spawnSync(
    'docker',
    ['run', '--rm', '--memory', '4g', '--shm-size', '1g', '-e', `SMOKE_UID=${process.getuid?.() ?? 1000}`, ...mounts,
      '-w', root, values.distro, 'bash', 'targets/desktop-container.sh',
      '--artifact', artifact, ...(values.signed ? ['--signed'] : []), '--', ...passThrough],
    { stdio: 'inherit' },
  );
  process.exit(result.status ?? 1);
}

const config = target === 'desktop' ? ['--config', 'playwright.desktop.config.ts'] : [];
// node itself instead of npx: Windows can't spawn npx.cmd without a shell
const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const result = spawnSync(process.execPath, [cli, 'test', ...config, ...passThrough], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    SMOKE_TARGET: target,
    SMOKE_ARTIFACT: artifact,
    SMOKE_DISTRO: values.distro ?? '',
    SMOKE_NO_SERVER: values['no-server'] ? '1' : '',
    SMOKE_SIGNED: values.signed ? '1' : '',
    SMOKE_E2E: values.e2e ? '1' : '',
    SMOKE_E2E_REF: values['e2e-ref'] ?? '',
    SMOKE_IMAGE_TAG: values['image-tag'] ?? '',
    SMOKE_HELM_SET: JSON.stringify(values.set ?? []),
  },
});
process.exit(result.status ?? 1);
