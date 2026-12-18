import { expect, test } from '@playwright/test';
import { productFiles, sh } from '../../lib/docker';

// Checks on the files the image or package adds, no running server needed.
// The target starts in global setup, after the test files are loaded: read
// its env in hooks.
let container: string;
let elves: string[];
// like the services run them: with every directory that holds a shared library
// ponytail: wider than a single service's path once .so files live in more
// than one product directory; derive it per service if that hides a miss
let libraryPath: string;

test.beforeAll(() => {
  test.setTimeout(180_000);
  container = process.env.SMOKE_CONTAINER!;
  const { code, out } = sh(
    container,
    `${productFiles} -size +1k -print | while read -r f; do
       if [ "$(head -c 4 "$f" | tail -c 3)" = ELF ]; then echo "$f"; fi
     done`,
  );
  expect(code, out).toBe(0);
  elves = out.split('\n').filter(Boolean);
  const libraryDirs = new Set(elves.filter((f) => /\.so(\.|$)/.test(f)).map((f) => f.replace(/\/[^/]+$/, '')));
  libraryPath = `LD_LIBRARY_PATH=${[...libraryDirs].join(':')}`;
});

test('every binary and library finds its libraries', () => {
  test.setTimeout(180_000);
  expect(elves.length, 'ELF files found').toBeGreaterThan(10);
  const { code, out } = sh(
    container,
    `command -v ldd >/dev/null || { echo "ldd is not installed"; exit 1; }
     export ${libraryPath}
     for f in ${elves.map((f) => `'${f}'`).join(' ')}; do
       ldd "$f" 2>&1 | grep "not found" | sed "s|^[[:space:]]*|MISSING $f: |"
     done`,
  );
  expect(code, out).toBe(0);
  const missing = out.split('\n').filter((l) => l.startsWith('MISSING ')).map((l) => l.slice(8));
  expect(missing, 'unresolved libraries, see Euro-Office/DocumentServer#547').toEqual([]);
});

test('x2t starts as the ds user', () => {
  const x2t = elves.find((f) => f.endsWith('/x2t'));
  expect(x2t, 'an x2t binary').toBeDefined();
  const { code, out } = sh(container, `${libraryPath} ${x2t}`, 'ds');
  expect(code, `x2t exited ${code}:\n${out}`).not.toBe(127);
  expect(out).toMatch(/USAGE/i);
});

test('fonts are generated', async () => {
  test.setTimeout(200_000);
  // a running server may still be generating them, other images ship them
  const missing = () =>
    ['AllFonts.js', 'font_selection.bin'].filter(
      (name) => !sh(container, `${productFiles} -name ${name} -size +0 -print`).out.trim(),
    );
  await expect
    .poll(missing, { message: 'missing or empty', timeout: process.env.SMOKE_URL ? 180_000 : 1_000, intervals: [2_000] })
    .toEqual([]);
});
