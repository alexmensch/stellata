// The origin keys a stage's baseline is written under, by the identity file it was built beside. See README.md#re-founding.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { LINEAGE_REPO_LAYOUT, MEMBERSHIP_LINEAGE, stageFile, stageFileName } from '../../../../src/catalog-format/pipeline-outputs/lineage-files';
import { hashBytes } from '../../../util/stamp-hash';
import type { HeaderRead } from '../baseline/lineage-header-pure';
import { identityRows, type IdentityRow } from './identity-pure';
import { OLD_KEYS, SPINE_KEY, refoundingOf, type BaselineKeys } from './refounding-pure';

const IDENTITY_FILE = stageFileName(MEMBERSHIP_LINEAGE.identity);
const IDENTITY_INPUT = stageFile(LINEAGE_REPO_LAYOUT.current, MEMBERSHIP_LINEAGE.identity);

/** By the identity file's sha1: build:catalog's stages share one. */
const held = new Map<string, BaselineKeys>();

export function baselineKeys(
  { baseline, header, dirs, current }: {
    /** The stage file the diff reads. */
    readonly baseline: string;
    /** Its header, which names the identity file by sha1. */
    readonly header: HeaderRead;
    readonly dirs: readonly string[];
    readonly current: () => Iterable<IdentityRow>;
  },
): BaselineKeys {
  const sha = header.kind === 'read' ? header.header.files[IDENTITY_FILE] ?? header.header.inputs[IDENTITY_INPUT] : undefined;
  const known = sha === undefined ? undefined : held.get(sha);
  if (known !== undefined) return known;
  for (const dir of dirs) {
    const path = resolve(dir, IDENTITY_FILE);
    if (!existsSync(path)) continue;
    const gzipped = readFileSync(path);
    if (sha !== hashBytes(gzipped)) continue;
    const bytes = gunzipSync(gzipped);
    const keys = OLD_KEYS.some((prefix) => bytes.includes(`\n${prefix}`)) ? refounded(bytes, path, current()) : { kind: 'current' } as const;
    held.set(sha, keys);
    return keys;
  }
  return gunzipSync(readFileSync(baseline)).includes(SPINE_KEY) ? { kind: 'lost' } : { kind: 'current' };
}

function refounded(bytes: Buffer, path: string, current: Iterable<IdentityRow>): BaselineKeys {
  const { keys, unmatched } = refoundingOf(identityRows(bytes.toString('utf8'), path), current);
  console.log(`lineage re-founding: ${keys.size} of ${keys.size + unmatched} old-keyed baseline records matched to a current one`);
  return { kind: 'refounded', keys };
}
