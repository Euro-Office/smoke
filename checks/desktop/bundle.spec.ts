import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { accessSync, closeSync, constants, existsSync, openSync, readSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { known, remindFixed } from '../../lib/known-check';

// The installed files: signature and that every binary finds its libraries.
// SMOKE_SIGNED (smoke desktop --signed) makes a missing signature fail; without
// it the result is only reported, the euro-office brand ships unsigned.

test.afterEach(remindFixed());

const app = () => process.env.SMOKE_APP!;
const signed = !!process.env.SMOKE_SIGNED;

const run = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20 });
  return { code: r.status, out: `${r.stdout}${r.stderr}`.trim(), error: r.error };
};

/** Regular files, without following symlinks: each file once */
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? files(path) : e.isFile() ? [path] : [];
  });
}

function readable(file: string): boolean {
  try {
    accessSync(file, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function magic(file: string): string {
  const fd = openSync(file, 'r');
  const head = Buffer.alloc(4);
  readSync(fd, head, 0, 4, 0);
  closeSync(fd);
  return head.toString('hex');
}

// Libraries a binary links but the app never loads: reported, not failed
const KNOWN_MISSING: [RegExp, string][] = [
  [/qsql\w+\.(so|dll)/i, 'Qt SQL driver for a database client the app does not use'],
  [/Qt6Quick3DSpatialAudiod?\./i, 'unused Qt module shipped without its dependencies'],
];
// System libraries the package doesn't pull in, a known issue on the legs
// known-issues.json names: the deb lacks GStreamer plugins-bad (the x64 runner
// image happens to have them), the rpm also NSS, libSM and Fedora's name of libbz2
const UNDECLARED = process.env.SMOKE_APP_RPM
  ? /: lib(gst(play|photography|gl)-1\.0|nss3|nssutil3|smime3|nspr4|plc4|plds4|SM|ICE|bz2)\.so/
  : /libgstreamermediaplugin\.so: libgst(play|photography|gl)-1\.0/;

function expectAllFound(missing: string[], what: string) {
  const unknown = missing.filter((m) => {
    const known = KNOWN_MISSING.find(([re]) => re.test(m));
    if (known) test.info().annotations.push({ type: 'known-missing', description: `${m} (${known[1]})` });
    return !known;
  });
  expect(unknown, what).toEqual([]);
}

/** Reports a result the brand doesn't promise, fails it when --signed says it should. */
function expectSigned(ok: boolean, what: string, out: string) {
  if (signed) expect(ok, `${what}:\n${out}`).toBe(true);
  else if (!ok) test.info().annotations.push({ type: 'unsigned', description: `${what}: ${out.split('\n').pop()}` });
}

test.describe('macOS', () => {
  test.skip(process.platform !== 'darwin');

  test('the bundle is intact', () => {
    // also true for an ad-hoc signature: nothing changed since it was signed
    const r = run('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app()]);
    expect(r.code, r.out).toBe(0);
  });

  test('Gatekeeper accepts it and the notarization is stapled', () => {
    const spctl = run('spctl', ['--assess', '-vv', app()]);
    expectSigned(spctl.code === 0, 'spctl --assess', spctl.out);
    const stapler = run('xcrun', ['stapler', 'validate', app()]);
    expectSigned(stapler.code === 0, 'stapler validate', stapler.out);
  });

  test('every Mach-O file finds its libraries', () => {
    test.setTimeout(300_000);
    const machO = files(app()).filter((f) => /^(cffaedfe|cafebabe|feedfacf)$/.test(magic(f)));
    expect(machO.length).toBeGreaterThan(10);
    const loads = new Map(machO.map((f) => [f, loadCommands(f)]));

    const missing: string[] = [];
    for (const [file, { dylibs, rpaths }] of loads) {
      // @executable_path is the app the file runs in, or a tool next to it (x2t)
      const inApp = file.lastIndexOf('.app/Contents/');
      const exeDirs = [
        ...(inApp < 0 ? [] : [join(file.slice(0, inApp + 4), 'Contents/MacOS')]),
        ...machO.filter((f) => dirname(f) === dirname(file) && loads.get(f)!.executable).map(dirname),
      ];
      const expand = (p: string, loader: string) =>
        (p.includes('@executable_path') ? exeDirs.map((d) => p.replace('@executable_path', d)) : [p]).map((e) =>
          e.replace('@loader_path', loader),
        );
      // dyld searches the rpaths of the file, then of the executable that loads it
      const searchPaths = [
        ...rpaths.flatMap((r) => expand(r, dirname(file))),
        ...machO
          .filter((f) => exeDirs.includes(dirname(f)) && loads.get(f)!.executable)
          .flatMap((exe) => loads.get(exe)!.rpaths.flatMap((r) => expand(r, dirname(exe)))),
      ];
      for (const lib of dylibs) {
        // the system libraries live in the dyld shared cache, not on disk
        if (/^\/(usr\/lib|System\/Library)\//.test(lib)) continue;
        const candidates = lib.startsWith('@rpath/')
          ? searchPaths.map((r) => join(r, lib.slice('@rpath/'.length)))
          : expand(lib, dirname(file));
        if (!candidates.some((c) => existsSync(c))) missing.push(`${file.slice(app().length + 1)}: ${lib}`);
      }
    }
    expectAllFound(missing, 'libraries no search path resolves');
  });
});

/** Required dylibs (not weak), LC_RPATHs and whether it's an executable, from otool */
function loadCommands(file: string) {
  // otool reads "name(member)" as an archive member: "editors_helper (GPU)" goes through a link
  const link = join(process.env.SMOKE_DESKTOP_TMP!, 'otool-input');
  rmSync(link, { force: true });
  symlinkSync(file, link);
  const { code, out } = run('otool', ['-hvl', link]);
  expect(code, `otool ${file}: ${out}`).toBe(0);
  const dylibs: string[] = [];
  const rpaths: string[] = [];
  let cmd = '';
  for (const line of out.split('\n')) {
    const m = line.match(/^\s+cmd (\S+)/);
    if (m) cmd = m[1];
    const value = line.match(/^\s+(?:name|path) (.+) \(offset \d+\)$/)?.[1];
    if (!value) continue;
    if (cmd === 'LC_LOAD_DYLIB' || cmd === 'LC_REEXPORT_DYLIB') dylibs.push(value);
    if (cmd === 'LC_RPATH') rpaths.push(value);
  }
  return { dylibs: [...new Set(dylibs)], rpaths: [...new Set(rpaths)], executable: / EXECUTE /.test(out) };
}

test.describe('Windows', () => {
  test.skip(process.platform !== 'win32');

  test('the binaries are signed', () => {
    test.setTimeout(300_000);
    const ps = run('powershell', [
      '-NoProfile',
      '-Command',
      `Get-ChildItem -Recurse -Include *.exe,*.dll '${app()}' | Get-AuthenticodeSignature | ` +
        `Where-Object Status -ne 'Valid' | ForEach-Object { "$($_.Status) $($_.Path)" }`,
    ]);
    expect(ps.code, ps.out).toBe(0);
    expectSigned(
      ps.out === '',
      'Authenticode',
      ps.out ? `${ps.out.split('\n').length} files not Valid, e.g. ${ps.out.split('\n')[0]}` : '',
    );
  });

  test('every exe and dll finds its DLLs', () => {
    test.setTimeout(300_000);
    const pe = files(app()).filter((f) => /\.(exe|dll|node)$/i.test(f) && magic(f).startsWith('4d5a'));
    expect(pe.length).toBeGreaterThan(10);
    const system32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
    // the app adds its converter directory to the DLL search path at runtime
    // ponytail: every DLL directory counts, check per process if that hides a miss
    const dllDirs = [...new Set(pe.filter((f) => /\.dll$/i.test(f)).map(dirname)), system32];
    const missing: string[] = [];
    for (const file of pe) {
      const r = run('llvm-objdump', ['-p', file]);
      expect(r.error, 'llvm-objdump on PATH (LLVM on the hosted runners)').toBeUndefined();
      for (const [, dll] of r.out.matchAll(/^\s*DLL Name: (\S+)/gm)) {
        // API sets resolve inside the loader, not to files
        if (/^(api|ext)-ms-/i.test(dll)) continue;
        if (![dirname(file), ...dllDirs].some((d) => existsSync(join(d, dll))))
          missing.push(`${file.slice(app().length + 1)}: ${dll}`);
      }
    }
    expectAllFound(missing, 'DLLs found neither next to the binary, in a DLL directory of the app nor in System32');
  });
});

test.describe('Linux', () => {
  test.skip(process.platform !== 'linux');

  test('every ELF file finds its libraries', () => {
    test.setTimeout(300_000);
    // unreadable files: the next check
    const elves = files(app()).filter((f) => readable(f) && magic(f) === '7f454c46');
    expect(elves.length).toBeGreaterThan(10);
    // as the launcher runs it: with every directory of the app that holds a library
    // ponytail: wider than the launcher's own LD_LIBRARY_PATH, read it from the launcher if that hides a miss
    const libraryPath = [...new Set(elves.filter((f) => /\.so(\.|$)/.test(f)).map(dirname))].join(':');
    const missing: string[] = [];
    for (const file of elves) {
      const r = spawnSync('ldd', [file], { encoding: 'utf8', env: { ...process.env, LD_LIBRARY_PATH: libraryPath } });
      for (const [, lib] of r.stdout.matchAll(/^\s*(\S+) => not found/gm)) missing.push(`${basename(file)}: ${lib}`);
    }
    expectAllFound(
      missing.filter((m) => !UNDECLARED.test(m)),
      'libraries ldd does not find',
    );
    known();
    expect(missing.filter((m) => UNDECLARED.test(m)), 'system libraries the package does not depend on').toEqual([]);
  });

  test('every file of the app is readable', () => {
    const unreadable = files(app()).filter((f) => !readable(f));
    known();
    expect(unreadable, 'files other users cannot read').toEqual([]);
  });
});
