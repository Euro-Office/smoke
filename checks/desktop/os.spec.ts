import { expect, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

// What the OS learns from the install: document types, the URL scheme, the
// update feed. Never changes the default apps of the machine it runs on.

// Launch Services records the path with symlinks (/var -> /private/var) resolved
const app = () => realpathSync(process.env.SMOKE_APP!);
const SCHEME = 'oo-office';
const OOXML = {
  docx: 'org.openxmlformats.wordprocessingml.document',
  xlsx: 'org.openxmlformats.spreadsheetml.sheet',
  pptx: 'org.openxmlformats.presentationml.presentation',
  odt: 'org.oasis-open.opendocument.text',
};

test.describe('macOS', () => {
  test.skip(process.platform !== 'darwin');
  const lsregister =
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
  const info = () =>
    JSON.parse(
      execFileSync('plutil', ['-convert', 'json', '-o', '-', join(app(), 'Contents/Info.plist')], { encoding: 'utf8' }),
    );

  test('Info.plist declares the document types and the URL scheme', () => {
    const plist = info();
    const types = plist.CFBundleDocumentTypes.flatMap((d: any) => d.LSItemContentTypes ?? []);
    for (const uti of Object.values(OOXML)) expect(types, uti).toContain(uti);
    const schemes = plist.CFBundleURLTypes.flatMap((u: any) => u.CFBundleURLSchemes);
    expect(schemes).toContain(SCHEME);
  });

  test('Launch Services registers the claims, the default apps stay', () => {
    // a probe file per type: which app opens it by default
    const defaults = () =>
      execFileSync('osascript', ['-l', 'JavaScript', '-e', HANDLERS, `${SCHEME}://smoke`, ...Object.values(OOXML)], {
        encoding: 'utf8',
      });
    const before = defaults();
    // ponytail: the dump is the whole database (~300k lines), a JXA LSCopy* query if it gets slow
    execFileSync(lsregister, ['-f', app()]);
    const dump = execFileSync(lsregister, ['-dump'], { encoding: 'utf8', maxBuffer: 1 << 30 });
    const record = dump.split(/^-{80}$/m).find((r) => r.includes(`path:                       ${app()} (`));
    expect(record, 'a Launch Services record for the app').toBeTruthy();
    const claimed = record!.match(/^claimed UTIs:\s+(.*)$/m)?.[1].split(', ') ?? [];
    for (const uti of Object.values(OOXML)) expect(claimed, uti).toContain(uti);
    expect(record!.match(/^claimed schemes:\s+(.*)$/m)?.[1]).toContain(`${SCHEME}:`);
    // the teardown unregisters it
    expect(defaults(), 'default apps after registering').toBe(before);
  });

  test('the update feed offers this version or a newer one', async () => {
    const plist = info();
    const feed = await (await fetch(plist.SUFeedURL)).text();
    const versions = [...feed.matchAll(/<sparkle:shortVersionString>([^<]+)</g)].map((m) => m[1]);
    expect(versions.length, plist.SUFeedURL).toBeGreaterThan(0);
    // builds of no tag (main) check the updater-test pre-release, which is only published by hand
    if (plist.SUFeedURL.includes('/releases/download/updater-test/')) {
      test.info().annotations.push({ type: 'updater-test feed', description: `${plist.SUFeedURL} offers ${versions.join(', ')}` });
      return;
    }
    const newest = versions.sort(compareVersions).pop()!;
    expect(compareVersions(newest, plist.CFBundleShortVersionString), `feed ${newest}`).toBeGreaterThanOrEqual(0);
  });
});

/** Default handler per URL scheme or content type, read only */
const HANDLERS = `
ObjC.import('AppKit');
ObjC.import('CoreServices');
function run(argv) {
  return argv.map((a) => {
    if (a.includes('://')) {
      const url = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString(a));
      return a + ' ' + (url.isNil() ? '-' : url.path.js);
    }
    const id = $.LSCopyDefaultRoleHandlerForContentType($(a), $.kLSRolesAll);
    return a + ' ' + (ObjC.unwrap(ObjC.castRefToObject(id)) || '-');
  }).join(String.fromCharCode(10));
}`;

const compareVersions = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(/[.-]/).map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

test.describe('Windows', () => {
  test.skip(process.platform !== 'win32');
  const reg = (key: string) => spawnSync('reg', ['query', key, '/s'], { encoding: 'utf8' }).stdout ?? '';
  const exe = () => join(app(), 'DesktopEditors.exe').toLowerCase();

  // Default apps (and Open with) list it through RegisteredApplications. The
  // per-extension OpenWithProgids only come with the association the
  // installer asks for, which a silent install skips without /FULLASSOCIATION.
  test('the app is registered for the file types', () => {
    const capabilities = [...reg('HKLM\\SOFTWARE\\RegisteredApplications').matchAll(/REG_SZ\s+(.+)$/gm)].map((m) =>
      m[1].trim(),
    );
    const ours = capabilities.filter((c) => reg(`HKLM\\${c}`).toLowerCase().includes('.docx'));
    for (const ext of ['docx', 'xlsx', 'pptx', 'odt']) {
      const progIds = ours.flatMap((c) =>
        [...reg(`HKLM\\${c}\\FileAssociations`).matchAll(new RegExp(`^\\s+\\.${ext}\\s+REG_SZ\\s+(\\S+)`, 'gim'))].map(
          (m) => m[1],
        ),
      );
      const opening = progIds.filter((id) =>
        reg(`HKLM\\SOFTWARE\\Classes\\${id}\\shell\\open\\command`).toLowerCase().includes(exe()),
      );
      expect(
        opening,
        `.${ext} in ${ours.join(', ') || 'no RegisteredApplications entry'}: ${progIds.join(', ')}`,
      ).not.toEqual([]);
    }
  });

  test('the URL scheme opens the app', () => {
    const key = reg(`HKLM\\SOFTWARE\\Classes\\${SCHEME}`);
    expect(key).toContain('URL Protocol');
    expect(key.toLowerCase()).toContain(exe());
  });
});

test.describe('Linux', () => {
  test.skip(process.platform !== 'linux');
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const desktopFile = () => {
    const pkgFiles = execFileSync('dpkg', ['-L', process.env.SMOKE_APP_PKG!], { encoding: 'utf8' }).split('\n');
    const file = pkgFiles.find((f) => /^\/usr\/share\/applications\/[^/]+\.desktop$/.test(f));
    expect(file, 'a .desktop file in /usr/share/applications').toBeTruthy();
    return file!;
  };

  test('the .desktop file is valid and declares the types and the scheme', () => {
    const file = desktopFile();
    const validate = spawnSync('desktop-file-validate', [file], { encoding: 'utf8' });
    expect(validate.status, validate.stdout + validate.stderr).toBe(0);
    const mime =
      readFileSync(file, 'utf8')
        .match(/^MimeType=(.*)$/m)?.[1]
        .split(';') ?? [];
    expect(mime).toContain(DOCX);
    expect(mime).toContain(`x-scheme-handler/${SCHEME}`);
  });

  test('xdg-mime knows the app for docx and the scheme', () => {
    const name = desktopFile().split('/').pop()!;
    // the runner has no other office app: the only handler is the default
    for (const type of [DOCX, `x-scheme-handler/${SCHEME}`]) {
      const r = spawnSync('xdg-mime', ['query', 'default', type], { encoding: 'utf8' });
      expect(r.stdout.trim(), type).toBe(name);
    }
  });
});
