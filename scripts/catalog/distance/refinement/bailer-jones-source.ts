// Bailer-Jones 2021 (/data/papers/index.md#bailerjones2021) DR3 distance posteriors, declared.

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import type { RowKeyed } from '../../../util/sources/row-ref-pure';
import { defineSource, type Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import type { BailerJonesIndex } from './distance-overrides-pure';

const BAILER_JONES_COLUMNS = ['source_id', 'r_med_geo', 'r_med_photogeo'] as const;

/** Parse the TSV produced by `refresh:bailer-jones` into a
 *  Gaia DR3 source_id → distance (pc) map. `source_id` is kept as a
 *  string: Gaia source_ids exceed `Number.MAX_SAFE_INTEGER`, so any
 *  numeric parse would silently corrupt the join key.
 *
 *  Per Bailer-Jones 2021 (/data/papers/index.md#bailerjones2021),
 *  `r_med_photogeo` is preferred when available
 *  (combines the parallax likelihood with a colour-and-magnitude
 *  population prior); `r_med_geo` is the geometric-only fallback for
 *  rows without photogeo (no usable G or BP–RP, or a colour outside the
 *  prior model's range). A dust-dimmed star's source takes `r_med_geo` alone:
 *  README.md#layer-1--bailer-jones-dr3-override. */
export function parseBailerJonesTsv(text: string, from: Declared & RowKeyed<string>, dustDimmed: BailerJonesIndex['dustDimmed']): BailerJonesIndex {
  const out = new Map<string, number>();
  for (const row of readTable({ ...from, columns: BAILER_JONES_COLUMNS }, text)) {
    const sourceId = row.sourceId('source_id');
    if (sourceId === null) continue;
    const photogeometric = dustDimmed.has(sourceId) ? null : row.float('r_med_photogeo');
    const d = photogeometric ?? row.float('r_med_geo');
    if (d === null || d <= 0) continue;
    out.set(sourceId, d);
  }
  return { source: from, distPc: out, dustDimmed };
}

export const BAILER_JONES = defineSource({
  file: DATA_FILES.bailerJones,
  hint: 'Re-run `pnpm run refresh:bailer-jones`.',
  rowKey: { id: 'i352', cardinality: 'one', text: (sourceId: string) => sourceId },
  parse: (input, dustDimmed: BailerJonesIndex['dustDimmed']): BailerJonesIndex => parseBailerJonesTsv(input.text(), BAILER_JONES, dustDimmed),
});
