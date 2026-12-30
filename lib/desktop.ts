import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { type PageTarget, Page, listPages } from './cdp';
import { prepareKeychain } from './keychain';
import { threadDump } from './threads';

export const PORT = 9333;
// Page.captureScreenshot hangs on a window macOS considers occluded
const SWITCHES = [`--remote-debugging-port=${PORT}`, '--disable-backgrounding-occluded-windows'];
// NSUserDefaults argument domain: no "move to Applications" modal, no update prompt
const MAC_DEFAULTS = ['-moveToApplicationsFolderAlertSuppress', 'YES', '-SUEnableAutomaticChecks', 'NO'];

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor<T>(check: () => Promise<T> | T, what: string, timeout = 60_000): Promise<NonNullable<T>> {
  const end = Date.now() + timeout;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (e) {
      last = e;
    }
    await sleep(500);
  }
  throw new Error(`timed out after ${timeout} ms waiting for ${what}${last ? `: ${last}` : ''}`);
}

/** sdkjs editor in the editor tab's iframe; the spreadsheet one is Asc.editor */
const FRAME = `document.querySelector('iframe').contentWindow`;
const EDITOR = `(${FRAME}.editor || ${FRAME}.Asc?.editor)`;

/**
 * One app instance with a fresh profile: CEF cache, settings.xml (which keeps
 * the launch switches) and recovery files live in a temp home.
 */
export class App {
  readonly home = mkdtempSync(join(process.env.SMOKE_DESKTOP_TMP!, 'home-'));
  readonly log = join(this.home, 'app.log');
  private process!: ChildProcess;
  exited!: Promise<number | null>;

  /** Starts the app with file. macOS hands the file over the way Finder does, through Launch Services. */
  async open(file: string): Promise<void> {
    const app = this;
    const exe = process.env.SMOKE_APP_EXE!;
    const mac = process.platform === 'darwin';
    const out = openSync(app.log, 'w');
    if (mac) prepareKeychain(app.home);
    app.process = spawn(exe, [...SWITCHES, ...(mac ? MAC_DEFAULTS : [file])], {
      stdio: ['ignore', out, out],
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        HOME: app.home,
        CFFIXED_USER_HOME: app.home,
        APPDATA: join(app.home, 'Roaming'),
        LOCALAPPDATA: join(app.home, 'Local'),
      },
    });
    app.exited = new Promise((resolve) => app.process.on('exit', (code) => resolve(code)));
    const died = app.exited.then((code) => {
      throw new Error(`the app exited during startup (${code}):\n${readFileSync(app.log, 'utf8').slice(-2000)}`);
    });
    died.catch(() => {});
    // Windows: DesktopEditors.exe only starts editors.exe with its arguments and exits
    const endpoint = waitFor(() => listPages(PORT), 'the DevTools endpoint');
    await (process.platform === 'win32' ? endpoint : Promise.race([endpoint, died]));
    if (mac) {
      // bounded: a sync call that hangs blocks Playwright's own timeouts too
      const open = spawnSync('open', ['-a', process.env.SMOKE_APP_LAUNCH!, file], {
        encoding: 'utf8',
        timeout: 30_000,
      });
      if (open.status !== 0) throw new Error(`open -a exited ${open.status ?? open.signal}: ${open.stderr}`);
    }
  }

  /** The editor tab, once its document finished loading */
  async editor(): Promise<Page> {
    const target = await waitFor(
      async () => (await listPages(PORT)).find((t: PageTarget) => t.url.includes('/apps/api/documents/')),
      'an editor tab',
    );
    const page = await Page.connect(target);
    await waitFor(() => page.evaluate(`!!(${EDITOR} && ${EDITOR}.isDocumentLoadComplete)`), 'the document to load');
    return page;
  }

  /** Any page, for a screenshot of a failure */
  async anyPage(): Promise<Page | undefined> {
    const [target] = await listPages(PORT).catch(() => []);
    return target && Page.connect(target);
  }

  /**
   * Quits like a user would (Cmd+Q, closing the window, SIGTERM) and returns
   * the exit code; on Windows 0 once editors.exe is gone, as it isn't our child.
   */
  async quit(timeout = 30_000): Promise<number | null> {
    const timedOut = () => Promise.reject(new Error(`the app did not quit within ${timeout} ms`));
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/IM', WIN_APP]);
      await waitFor(() => !windowsAppRunning(), `${WIN_APP} to exit`, timeout);
      return 0;
    }
    if (process.platform === 'darwin')
      spawnSync('osascript', ['-e', `tell application id "${process.env.SMOKE_APP_ID}" to quit`], { timeout });
    else this.process.kill('SIGTERM');
    return Promise.race([this.exited, sleep(timeout).then(timedOut)]);
  }

  /** Linux, for a failure: the threads of the app, while it still runs. */
  threads(): string | undefined {
    return process.platform === 'linux' && this.process?.exitCode === null ? threadDump(this.process.pid!) : undefined;
  }

  /** Makes sure nothing this instance started keeps running. */
  kill(): void {
    // CI only on Windows (see targets/desktop.ts): no other editors.exe to hit
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/IM', WIN_APP]);
    else {
      try {
        process.kill(-this.process.pid!, 'SIGKILL');
      } catch {
        // already gone
      }
    }
  }
}

/** The whole screen, native dialogs included, which a page screenshot misses. True if it worked. */
export function captureScreen(file: string): boolean {
  const [cmd, ...args] =
    process.platform === 'darwin'
      ? ['screencapture', '-x', file]
      : process.platform === 'win32'
        ? [
            'powershell',
            '-NoProfile',
            '-Command',
            `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; ` +
              `$i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${file}')`,
          ]
        : ['import', '-window', 'root', file];
  return spawnSync(cmd, args, { timeout: 20_000 }).status === 0;
}

const WIN_APP = 'editors.exe';
const windowsAppRunning = () =>
  spawnSync('tasklist', ['/FI', `IMAGENAME eq ${WIN_APP}`, '/NH'], { encoding: 'utf8' }).stdout.includes(WIN_APP);

/** The files of the installed Linux package SMOKE_APP_PKG, an .rpm with SMOKE_APP_RPM, else a .deb */
export const packageFiles = () =>
  (process.env.SMOKE_APP_RPM
    ? execFileSync('rpm', ['-ql', process.env.SMOKE_APP_PKG!], { encoding: 'utf8' })
    : execFileSync('dpkg', ['-L', process.env.SMOKE_APP_PKG!], { encoding: 'utf8' })
  ).split('\n');

export const editorEval = <T>(page: Page, expression: string) => page.evaluate<T>(`(api => ${expression})(${EDITOR})`);

/** The text of every entry of a zip (docx, xlsx, ...), concatenated */
export function zipText(file: string): string {
  const zip = readFileSync(file);
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error(`${file} is not a zip`);
  let entry = zip.readUInt32LE(eocd + 16);
  const parts: string[] = [];
  for (let i = zip.readUInt16LE(eocd + 10); i > 0; i--) {
    const method = zip.readUInt16LE(entry + 10);
    const size = zip.readUInt32LE(entry + 20);
    const local = zip.readUInt32LE(entry + 42);
    const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(data, data + size);
    parts.push((method === 8 ? inflateRawSync(raw) : raw).toString('utf8'));
    entry += 46 + zip.readUInt16LE(entry + 28) + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  return parts.join('\n');
}
