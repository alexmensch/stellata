import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GAIA_NSS } from '../catalog/sources/gaia-nss-source';
import { isReadable } from '../util/sources/source';
import { columnTable } from '../util/tsv/table-pure';
import { runStages } from './build-binaries';
import { BUILD_BINARIES_INPUTS, FULL_RUN_TIMEOUT_MS } from './build-binaries-inputs-fixture';
import { MULTIPLES_TSV, MULTIPLES_TSV_PATH } from './multiples-tsv';
import { SPOT_CHECK_GROUND_TRUTH } from './resolve/spot-check-source';

/** The NSS file with each source's rows reversed in the slots they hold. */
function reverseNssTieOrder(text: string): { text: string; reordered: number } {
  const [header, ...rows] = text.split('\n');
  const sourceIdColumn = header.split('\t').indexOf('source_id');
  if (sourceIdColumn < 0) throw new Error('NSS header has no source_id column');
  const slots = new Map<string, number[]>();
  rows.forEach((row, i) => {
    if (row === '') return;
    const sourceId = row.split('\t')[sourceIdColumn];
    slots.set(sourceId, [...(slots.get(sourceId) ?? []), i]);
  });
  const out = [...rows];
  let reordered = 0;
  for (const at of slots.values()) {
    if (at.length < 2) continue;
    reordered++;
    at.forEach((slot, k) => { out[slot] = rows[at[at.length - 1 - k]]; });
  }
  return { text: [header, ...out].join('\n'), reordered };
}

describe.skipIf(![...BUILD_BINARIES_INPUTS, SPOT_CHECK_GROUND_TRUTH].every(isReadable))('the NSS file\'s tie order', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('leaves multiples.tsv byte for byte when each source\'s solutions are reversed', async () => {
    const shuffled = reverseNssTieOrder(readFileSync(resolve(__dirname, '../..', GAIA_NSS.file), 'utf8'));
    expect(shuffled.reordered).toBeGreaterThan(0);
    vi.spyOn(GAIA_NSS, 'read').mockReturnValue(columnTable(GAIA_NSS, shuffled.text));
    const { multiples } = await runStages(() => {});
    expect(MULTIPLES_TSV.serialize(multiples.rows) === readFileSync(MULTIPLES_TSV_PATH, 'utf8')).toBe(true);
  }, FULL_RUN_TIMEOUT_MS);
});
