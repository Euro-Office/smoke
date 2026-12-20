import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { packageFiles } from '../lib/desktop';
import { desktopLeg } from '../lib/known-issues';

/**
 * Playwright global setup of the desktop target: installs the desktop editors
 * package for this OS (dmg, Inno .exe, .deb or .rpm) and hands its location to the
 * checks in env. The returned function is the teardown.
 *
 * - SMOKE_APP: the installed app, macOS: the .app bundle, else its directory
 * - SMOKE_APP_EXE: the executable to launch
 * - SMOKE_APP_LAUNCH: macOS: the bundle to launch, see isolate()
 * - SMOKE_DISTRO, SMOKE_PACKAGE_VERSION: the leg and version for known-issues.json
 */
export default async function setup() {
  const { SMOKE_ARTIFACT: artifact = '' } = process.env;
  const { leg, version } = desktopLeg(basename(artifact), process.platform, process.arch);
  process.env.SMOKE_DISTRO = leg;
  process.env.SMOKE_PACKAGE_VERSION = version;
  mkdirSync('reports', { recursive: true });
  // RUNNER_TEMP: a long path on Windows, tmpdir() is 8.3 there (RUNNER~1)
  const tmp = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'smoke-desktop-'));
  process.env.SMOKE_DESKTOP_TMP = tmp;
  const cleanup: (() => void)[] = [() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })];
  const teardown = () => {
    for (const step of cleanup.reverse()) {
      try {
        step();
      } catch (e) {
        console.warn(`cleanup: ${e}`);
      }
    }
  };
  try {
    let file = artifact;
    if (/^https?:\/\//.test(artifact)) {
      file = join(tmp, basename(new URL(artifact).pathname));
      const curl = spawnSync('curl', ['-fsSL', '--retry', '3', '-o', file, artifact], { stdio: 'inherit' });
      if (curl.status !== 0) throw new Error(`downloading ${artifact} failed`);
    }
    if (process.platform === 'darwin') installDmg(file, tmp, cleanup);
    else if (!process.env.CI) throw new Error('the desktop target installs system-wide here: run it in CI or a VM');
    else if (process.platform === 'win32') installInno(file, tmp);
    else installLinux(file);
  } catch (e) {
    teardown();
    throw e;
  }
  return teardown;
}

const lsregister =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/**
 * Copies the app out of the dmg into a temp "Applications" folder, as a user
 * would drag it. An .app directory is copied the same way.
 */
function installDmg(artifact: string, tmp: string, cleanup: (() => void)[]) {
  const app = artifact.endsWith('.app') ? copyApp(artifact, tmp) : copyFromDmg(artifact, tmp);
  // the helper apps inside get records of their own
  const unregister = (path: string) => () => {
    const nested = spawnSync('find', [path, '-name', '*.app', '-type', 'd'], { encoding: 'utf8' }).stdout.split('\n');
    for (const bundle of nested.filter(Boolean)) spawnSync(lsregister, ['-u', bundle]);
  };
  cleanup.push(unregister(app));
  process.env.SMOKE_APP = app;
  process.env.SMOKE_APP_LAUNCH = isolate(app, tmp);
  if (process.env.SMOKE_APP_LAUNCH !== app) cleanup.push(unregister(process.env.SMOKE_APP_LAUNCH));
  const plist = (key: string, bundle: string) =>
    execFileSync('plutil', ['-extract', key, 'raw', join(bundle, 'Contents/Info.plist')], { encoding: 'utf8' }).trim();
  process.env.SMOKE_APP_ID = plist('CFBundleIdentifier', process.env.SMOKE_APP_LAUNCH);
  // what the isolated copy left in ~/Library/Preferences (the app's own keys)
  if (!process.env.CI)
    cleanup.push(() => {
      spawnSync('defaults', ['delete', process.env.SMOKE_APP_ID!]);
      rmSync(join(homedir(), 'Library/Preferences', `${process.env.SMOKE_APP_ID}.plist`), { force: true });
    });
  process.env.SMOKE_APP_EXE = join(process.env.SMOKE_APP_LAUNCH, 'Contents/MacOS', plist('CFBundleExecutable', app));
}

function copyApp(app: string, tmp: string): string {
  const copy = join(tmp, 'Applications', basename(app));
  // ditto keeps the signature's extended attributes and symlinks as they are
  execFileSync('ditto', [app, copy]);
  return copy;
}

function copyFromDmg(dmg: string, tmp: string): string {
  const mnt = join(tmp, 'mnt');
  mkdirSync(mnt);
  execFileSync('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-noverify', '-mountpoint', mnt, dmg]);
  try {
    const name = readdirSync(mnt).find((f) => f.endsWith('.app'));
    if (!name) throw new Error(`no .app in ${basename(dmg)}`);
    return copyApp(join(mnt, name), tmp);
  } finally {
    execFileSync('hdiutil', ['detach', mnt, '-force']);
  }
}

/**
 * Off CI, the copy that gets launched has its own bundle id: macOS keeps
 * preferences per bundle id in the real home (cfprefsd ignores
 * CFFIXED_USER_HOME), and an installed Euro-Office must keep its own. The copy
 * is an APFS clone, re-signed ad hoc. CI launches the bundle as released.
 */
function isolate(app: string, tmp: string): string {
  if (process.env.CI) return app;
  const copy = join(tmp, 'isolated', basename(app));
  mkdirSync(join(tmp, 'isolated'));
  execFileSync('cp', ['-cR', app, copy]);
  const id = execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(app, 'Contents/Info.plist')], {
    encoding: 'utf8',
  }).trim();
  execFileSync('plutil', [
    '-replace',
    'CFBundleIdentifier',
    '-string',
    `${id}.smoke`,
    join(copy, 'Contents/Info.plist'),
  ]);
  execFileSync('codesign', ['--force', '--sign', '-', '--preserve-metadata=entitlements,flags,runtime', copy], {
    stdio: 'ignore',
  });
  return copy;
}

/** Inno Setup installer, silent, into a temp directory. Needs admin, as on the hosted runners. */
function installInno(exe: string, tmp: string) {
  const dir = join(tmp, 'app');
  const r = spawnSync(
    exe,
    ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', `/DIR=${dir}`, `/LOG=${join('reports', 'install.log')}`],
    {
      stdio: 'inherit',
    },
  );
  if (r.status !== 0) throw new Error(`${basename(exe)} exited ${r.status}, see reports/install.log`);
  process.env.SMOKE_APP = dir;
  process.env.SMOKE_APP_EXE = join(dir, 'DesktopEditors.exe');
  skipUpdateQuestion(join(dir, 'editors.exe'));
}

/**
 * WinSparkle asks on the second launch whether to check for updates, in a
 * window of its own that takes taskkill's WM_CLOSE, so the app stays open.
 * Answers "Don't check" in its HKCU key, named after the VERSIONINFO of the
 * exe (macOS: SUEnableAutomaticChecks in lib/desktop.ts).
 */
function skipUpdateQuestion(exe: string) {
  const r = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$v = (Get-Item -LiteralPath '${exe}').VersionInfo; ` +
        `$k = 'HKCU:\\Software\\' + $(if ($v.CompanyName) { $v.CompanyName + '\\' }) + $v.ProductName + '\\WinSparkle'; ` +
        `New-Item -Path $k -Force | Out-Null; New-ItemProperty -Path $k -Name CheckForUpdates -Value '0' -PropertyType String -Force | Out-Null; $k`,
    ],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`writing the WinSparkle settings failed: ${r.stderr}`);
  console.log(`WinSparkle: CheckForUpdates=0 in ${r.stdout.trim()}`);
}

/**
 * apt installs the .deb, dnf the .rpm (in a distro container, see
 * targets/desktop-container.sh), with their dependencies; the launcher in
 * /usr/bin sets up the library path.
 */
function installLinux(file: string) {
  const rpm = file.endsWith('.rpm');
  const path = file.startsWith('/') ? file : `./${file}`;
  const r = spawnSync(
    'sudo',
    rpm ? ['dnf', 'install', '-y', path] : ['apt-get', 'install', '-y', '--no-install-recommends', path],
    {
      stdio: 'inherit',
      env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' },
    },
  );
  if (r.status !== 0) throw new Error(`installing ${basename(file)} failed, see the output above`);
  const pkg = rpm
    ? execFileSync('rpm', ['-qp', '--qf', '%{NAME}', file], { encoding: 'utf8' }).trim()
    : execFileSync('dpkg-deb', ['-f', file, 'Package'], { encoding: 'utf8' }).trim();
  process.env.SMOKE_APP_PKG = pkg;
  process.env.SMOKE_APP_RPM = rpm ? '1' : '';
  const files = packageFiles();
  const binary = files.find((f) => /^\/opt\/.*\/DesktopEditors$/.test(f));
  // the package also links "desktopeditors" to the launcher, take the file
  const launcher = files.find((f) => f.startsWith('/usr/bin/') && lstatSync(f).isFile());
  if (!binary || !launcher) throw new Error(`no DesktopEditors in /opt or launcher in /usr/bin in ${pkg}`);
  process.env.SMOKE_APP = binary.replace(/\/DesktopEditors$/, '');
  process.env.SMOKE_APP_EXE = launcher;
}
