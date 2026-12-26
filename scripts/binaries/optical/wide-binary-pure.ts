// The wide-binary witness: El-Badry 2021 (/data/papers/index.md#elbadry2021) lists the pair's two Gaia sources with little room for chance. See README.md#what-each-witness-decides.

import type { Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import type { PairEvidence } from './evidence-pure';

/** The paper's high-confidence cut on its ratio of chance to real density, about 90 % bound. */
export const CHANCE_ALIGNMENT_RATIO_MAX = 0.1;

/** Each listed pair's chance-alignment ratio, whichever source is named first. */
export type WideBinaries = ReadonlyMap<string, number>;

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const COLUMNS = ['source_id_1', 'source_id_2', 'chance_alignment_ratio'] as const;

export function parseWideBinaries(text: string, from: Declared): WideBinaries {
  const out = new Map<string, number>();
  for (const row of readTable({ ...from, columns: COLUMNS }, text)) {
    const key = pairKey(row.requiredSourceId('source_id_1'), row.requiredSourceId('source_id_2'));
    if (out.has(key)) row.fail(`${key} is listed twice`);
    out.set(key, row.requiredFloat('chance_alignment_ratio'));
  }
  return out;
}

export function wideBinaryTestimony({ pair: { primary, secondary }, wideBinaries }: PairEvidence): 'physical' | 'silent' {
  if (primary.gaia === null || secondary.gaia === null) return 'silent';
  const ratio = wideBinaries.get(pairKey(primary.gaia.value, secondary.gaia.value));
  return ratio !== undefined && ratio < CHANCE_ALIGNMENT_RATIO_MAX ? 'physical' : 'silent';
}
