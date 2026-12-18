import { expect, test } from '@playwright/test';
import { serverRoot, sh } from '../../lib/docker';

// Checks on the installed files, no running server needed. The target starts
// in global setup, after the test files are loaded: read its env in hooks.
let container: string;
let root: string;
// what the converter service runs with
let libraryPath: string;

test.beforeAll(() => {
  container = process.env.SMOKE_CONTAINER!;
  root = serverRoot(container);
  libraryPath = `LD_LIBRARY_PATH=${root}/server/FileConverter/bin:${root}/server/FileConverter/lib`;
});

test('every converter binary and tool finds its libraries', () => {
  test.setTimeout(180_000);
  const { code, out } = sh(
    container,
    `cd ${root}/server && export ${libraryPath} && command -v ldd >/dev/null || { echo "ldd is not installed"; exit 1; }
     find FileConverter tools -type f | while read -r f; do
       [ "$(head -c 4 "$f" | tail -c 3)" = ELF ] || continue
       echo "ELF $f"
       ldd "$f" 2>&1 | grep "not found" | sed "s|^[[:space:]]*|MISSING $f: |"
     done`,
  );
  expect(code, out).toBe(0);
  const lines = out.split('\n');
  expect(lines.filter((l) => l.startsWith('ELF ')).length, 'ELF files scanned').toBeGreaterThan(10);
  const missing = lines.filter((l) => l.startsWith('MISSING ')).map((l) => l.slice(8));
  expect(missing, 'unresolved libraries, see Euro-Office/DocumentServer#547').toEqual([]);
});

test('x2t starts as the ds user', () => {
  const { code, out } = sh(container, `${libraryPath} ${root}/server/FileConverter/bin/x2t`, 'ds');
  expect(code, `x2t exited ${code}:\n${out}`).not.toBe(127);
  expect(out).toMatch(/USAGE/i);
});

test('fonts are generated', () => {
  const { out } = sh(
    container,
    `for f in sdkjs/common/AllFonts.js server/FileConverter/bin/font_selection.bin; do
       echo "$f $(wc -c < ${root}/$f 2>/dev/null || echo 0)"
     done`,
  );
  for (const line of out.trim().split('\n')) {
    const [file, size] = line.split(' ');
    expect(Number(size), `${root}/${file} size`).toBeGreaterThan(0);
  }
});
