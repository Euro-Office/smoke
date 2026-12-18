import { expect, test } from '@playwright/test';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '../../lib/cdp';
import { App, captureScreen, editorEval, waitFor, zipText } from '../../lib/desktop';

// Open a file the way the OS hands it over, type through the DevTools input
// API (as a keyboard would), save, quit, and find the text in the saved file.
// One app instance per file: the app is single-instance.

let app: App | undefined;
let page: Page | undefined;

test.afterEach(async ({}, testInfo) => {
  // after a timeout the hook would get none left for the attachments
  testInfo.setTimeout(testInfo.timeout + 60_000);
  if (testInfo.status !== testInfo.expectedStatus && app) {
    await testInfo.attach('app.log', { path: app.log });
    // the whole screen shows native dialogs too, the page only itself
    const screen = testInfo.outputPath('screen.png');
    if (captureScreen(screen)) await testInfo.attach('screen', { path: screen, contentType: 'image/png' });
    page ??= await app.anyPage().catch(() => undefined);
    const shot = await page?.screenshot().catch(() => undefined);
    if (shot) await testInfo.attach('page', { body: shot, contentType: 'image/png' });
  }
  page?.close();
  app?.kill();
  page = app = undefined;
});

// xlsx: typing goes into the active cell, Enter commits it
for (const [format, commit] of [
  ['docx', false],
  ['xlsx', true],
] as const) {
  test(`opens, edits and saves a ${format}`, async () => {
    test.setTimeout(180_000);
    const file = join(mkdtempSync(join(process.env.SMOKE_DESKTOP_TMP!, 'doc-')), `smoke.${format}`);
    copyFileSync(join(import.meta.dirname, '../../fixtures', `fixture.${format}`), file);
    const marker = `smoke-${format}-${Date.now()}`;

    await test.step('launch with the file', async () => {
      app = new App();
      await app.open(file);
    });
    await test.step('wait for the document', async () => {
      page = await app!.editor();
      expect(await page.evaluate('document.title')).toBeTruthy();
    });
    await test.step('type, save, find the text in the file', async () => {
      await page!.send('Input.insertText', { text: marker });
      if (commit)
        for (const type of ['keyDown', 'keyUp'])
          await page!.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await waitFor(() => editorEval(page!, 'api.isDocumentModified()'), 'the document to be modified', 10_000);
      await editorEval(page!, 'api.asc_Save()');
      // saving converts back to the format in the background
      await waitFor(() => zipText(file).includes(marker), `${marker} in the saved ${format}`, 30_000);
      await waitFor(async () => !(await editorEval(page!, 'api.isDocumentModified()')), 'the save to finish', 10_000);
    });
    await test.step('quit', async () => {
      page!.close();
      page = undefined;
      if (process.platform === 'win32' && format === 'xlsx') {
        // known: fails here once it quits, then drop this branch
        const known = 'editors.exe ignores the window close (taskkill) after saving an xlsx';
        test.info().annotations.push({ type: 'known-bug', description: known });
        await expect(app!.quit(), known).rejects.toThrow(/editors\.exe to exit/);
        return;
      }
      expect(await app!.quit(), 'exit code').toBe(0);
    });
  });
}
