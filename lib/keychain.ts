import { spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

type Run = (cmd: string, args: string[], env: NodeJS.ProcessEnv) => { status: number | null; stderr?: string };

const run: Run = (cmd, args, env) => spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 30_000 });

/**
 * macOS: gives the app in the temp home an unlocked default keychain, because
 * at its first start it adds its crypto key there and waits on a "Keychain Not
 * Found" dialog without one. By default a throwaway keychain is created inside
 * home; with `override` (SMOKE_KEYCHAINS) that folder is linked as
 * Library/Keychains instead. With HOME set to the temp home `security` reads
 * and writes the preferences there, so the real default keychain and search
 * list are never touched.
 */
export function prepareKeychain(home: string, override = process.env.SMOKE_KEYCHAINS, exec: Run = run): void {
  const dir = join(home, 'Library/Keychains');
  if (override) {
    mkdirSync(join(home, 'Library'), { recursive: true });
    return symlinkSync(override, dir);
  }
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(home, 'Library/Preferences'), { recursive: true });
  const keychain = join(dir, 'smoke.keychain-db');
  const env = { ...process.env, HOME: home, CFFIXED_USER_HOME: home };
  for (const args of [
    ['create-keychain', '-p', '', keychain],
    ['set-keychain-settings', keychain],
    ['unlock-keychain', '-p', '', keychain],
    ['default-keychain', '-d', 'user', '-s', keychain],
  ]) {
    const r = exec('security', args, env);
    if (r.status !== 0) throw new Error(`security ${args[0]} exited ${r.status}: ${r.stderr}`);
  }
}
