// Test-only: a generated script run in a real tsx process, for what only V8's own heap limit shows.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { tsxCommand } from '../../pipeline/processes';

/** Its exit status. */
export function scriptStatus(body: string, env: NodeJS.ProcessEnv): number | null {
  const dir = mkdtempSync(join(tmpdir(), 'heap-script-'));
  try {
    const script = join(dir, 'script.mts');
    writeFileSync(script, body);
    return spawnSync(...tsxCommand([script]), { env, stdio: 'ignore' }).status;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
