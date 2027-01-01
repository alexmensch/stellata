// The re-founding a baseline directory needs, read off its identity file. See README.md#re-founding.

import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

import { MEMBERSHIP_LINEAGE, stageFile } from '../../../../src/catalog-format/pipeline-outputs/lineage-files';
import { LINEAGE_LAYOUT } from '../storage/lineage-layout-pure';
import { identityRows, type IdentityRow } from './identity-pure';
import { refoundingOf, type Refounding } from './refounding-pure';

/** `previous` is read too: build:membership has rotated the old identity file there before build:catalog diffs. */
export function baselineRefounding(baselineDir: string, current: () => Iterable<IdentityRow>): Refounding | null {
  for (const dir of [baselineDir, LINEAGE_LAYOUT.previous]) {
    const path = stageFile(dir, MEMBERSHIP_LINEAGE.identity);
    if (!existsSync(path)) continue;
    const bytes = gunzipSync(readFileSync(path));
    if (bytes.includes('\nspine:')) {
      const { keys, unmatched } = refoundingOf(identityRows(bytes.toString('utf8'), path), current());
      console.log(`lineage re-founding: ${keys.size} of ${keys.size + unmatched} spine-keyed baseline records matched to a current one`);
      return keys;
    }
  }
  return null;
}
