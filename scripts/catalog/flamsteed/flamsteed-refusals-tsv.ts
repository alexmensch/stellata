// Codec for data/membership/flamsteed-refusals.tsv. See README.md#the-refused-numbers.

import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineArtifact, nullableCell } from '../../util/tsv/artifact-pure';
import type { FlamsteedRefusalRow } from './flamsteed-refusals-pure';
import { FLAMSTEED_REFUSALS, FLAMSTEED_SOURCES } from './flamsteed-pure';

export const FLAMSTEED_REFUSAL_LEDGER = defineArtifact({
  file: DATA_FILES.flamsteedRefusals,
  columns: ['source', 'simbad_oid', 'hip', 'hd', 'designation', 'reason', 'evidence'],
  hint: 'Re-run `pnpm run build:membership`.',
  order: (a: FlamsteedRefusalRow, b: FlamsteedRefusalRow) => compareCodeUnits(a.source, b.source)
    || ascending(a.simbadOid ?? 0, b.simbadOid ?? 0) || compareCodeUnits(a.designation, b.designation),
  decode: (row): FlamsteedRefusalRow => ({
    source: row.oneOf('source', FLAMSTEED_SOURCES),
    simbadOid: row.int('simbad_oid'),
    hip: row.raw('hip'),
    hd: row.raw('hd'),
    designation: row.raw('designation'),
    reason: row.oneOf('reason', FLAMSTEED_REFUSALS),
    evidence: row.raw('evidence'),
  }),
  encode: (r) => ({
    source: r.source, simbad_oid: nullableCell(r.simbadOid), hip: r.hip, hd: r.hd, designation: r.designation, reason: r.reason, evidence: r.evidence,
  }),
});
