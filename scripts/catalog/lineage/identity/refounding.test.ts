import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hashBytes } from '../../../util/stamp-hash';
import type { HeaderRead } from '../baseline/lineage-header-pure';
import { gzipText } from '../lineage-io';
import { identityRow, identityText } from './identity-pure';
import { baselineKeys } from './refounding';

const identity = (key: string, tyc: string) => gzipText(identityText([identityRow(key, { tyc, hip: '', hd: '', gl: '', gaia_source_id: '' }, [])]));

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'refounding-')); });
afterEach(() => { rmSync(dir, { recursive: true }); });

/** A baseline keyed `stageKey`, built beside `builtWith`, with each folder's identity file as it is now. */
function keysOf(stageKey: string, builtWith: Uint8Array, current: Uint8Array, previous: Uint8Array) {
  const dirs = ['lineage', 'lineage.previous'].map((d) => join(dir, d));
  for (const [i, bytes] of [current, previous].entries()) {
    mkdirSync(dirs[i]);
    writeFileSync(join(dirs[i], 'identity.tsv.gz'), bytes);
  }
  const baseline = join(dir, 'placement.tsv.gz');
  writeFileSync(baseline, gzipText(`placement\t${stageKey}\toutcome\tc\t\t\n`));
  const header: HeaderRead = {
    kind: 'read', onDisk: {},
    header: { stage: 'placement', commit: 'c', files: {}, inputs: { 'build/lineage/identity.tsv.gz': hashBytes(builtWith) } },
  };
  return baselineKeys({ baseline, header, dirs, current: () => [identityRow('i259:1', { tyc: '9-9-1', hip: '', hd: '', gl: '', gaia_source_id: '' }, [])] });
}

describe('baselineKeys', () => {
  it('re-keys a baseline by the identity file it was built beside, already rotated into the previous folder', () => {
    const old = identity('spine:4', '9-9-1');
    expect(keysOf('spine:4', old, identity('i259:1', '9-9-1'), old)).toEqual({ kind: 'refounded', keys: new Map([['spine:4', 'i259:1']]) });
  });

  it('leaves a baseline built beside the new keys alone, whatever the previous folder holds', () => {
    const now = identity('i259:2', '9-9-2');
    expect(keysOf('i259:2', now, now, identity('spine:5', '9-9-2'))).toEqual({ kind: 'current' });
  });

  it.each(['spine:6', 'iv25:9-9-3'])('says so when membership rotated twice and the old identity file is gone: %s', (old) => {
    const now = identity('i259:3', '9-9-3');
    expect(keysOf(old, identity(old, '9-9-3'), now, now)).toEqual({ kind: 'lost' });
  });
});
