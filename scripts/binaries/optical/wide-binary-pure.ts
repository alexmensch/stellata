// The wide-binary witness: El-Badry 2021 (/data/papers/index.md#elbadry2021) lists the pair's two Gaia sources with little room for chance. See README.md#what-each-witness-decides.

import type { Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import type { PairEvidence } from './evidence-pure';

/** The paper's high-confidence cut on its ratio of chance to real density, about 90 % bound. */
export const CHANCE_ALIGNMENT_RATIO_MAX = 0.1;

export interface WideBinaries {
  /** The pair's chance-alignment ratio, whichever source is named first; undefined where the catalogue lists no such pair. */
  ratio(a: string, b: string): number | undefined;
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const COLUMNS = ['source_id_1', 'source_id_2', 'chance_alignment_ratio'] as const;

/** The pairs whose two sources are both in `sources`; asking for a source outside it throws, since its pairs were never read. */
export function parseWideBinaries(table: string | Uint8Array, from: Declared, sources: ReadonlySet<string>): WideBinaries {
  const out = new Map<string, number>();
  for (const row of readTable({ ...from, columns: COLUMNS }, table)) {
    const [a, b] = [row.requiredSourceId('source_id_1'), row.requiredSourceId('source_id_2')];
    if (!sources.has(a) || !sources.has(b)) continue;
    const key = pairKey(a, b);
    if (out.has(key)) row.fail(`${key} is listed twice`);
    out.set(key, row.requiredFloat('chance_alignment_ratio'));
  }
  return {
    ratio: (a, b) => {
      for (const source of [a, b]) if (!sources.has(source)) throw new Error(`${from.file}: it was not read for source ${source}`);
      return out.get(pairKey(a, b));
    },
  };
}

export function wideBinaryTestimony({ pair: { primary, secondary }, wideBinaries }: PairEvidence): 'physical' | 'silent' {
  if (primary.gaia === null || secondary.gaia === null) return 'silent';
  const ratio = wideBinaries.ratio(primary.gaia.value, secondary.gaia.value);
  return ratio !== undefined && ratio < CHANCE_ALIGNMENT_RATIO_MAX ? 'physical' : 'silent';
}
