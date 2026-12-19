/**
 * The DocumentServer commit or tag a package was built from: the given ref,
 * else the commit its NOTICE names (packages built with document-server-package
 * 83f159e or later), else the release tag of its version. Never main.
 */
export function sourceRef(ref: string, notice: string, version: string): string {
  if (ref) return ref;
  const commit = notice.match(/commit ([0-9a-f]{40}) of DocumentServer\b/);
  if (commit) return commit[1];
  // a release build is <version>-<number>; others (0~dev.5) have no tag of their own
  const release = version.match(/^(\d+\.\d+\.\d+)-\d+$/);
  if (!release) throw new Error(`package ${version} names no source commit and is no release: pass --e2e-ref`);
  return `v${release[1]}`;
}
