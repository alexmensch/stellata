// Gaia DR3's two pulsator tables, declared, each read as the period and time of maximum per source.

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';

const PULSATOR_COLUMNS = ['source_id', 'pf', 'p1_o', 'epoch_g'] as const;

/** `epoch_g` counts days from this barycentric Julian Date. */
const GAIA_EPOCH_ZERO_BJD = 2_455_197.5;

export interface GaiaPulsator {
  /** The fundamental mode's period, else the first overtone's. */
  readonly periodDays: number | null;
  /** The Julian Date of a G-band maximum. */
  readonly maximumJd: number | null;
}

export function parseGaiaPulsators(text: string, from: Declared): Map<string, GaiaPulsator> {
  const out = new Map<string, GaiaPulsator>();
  for (const row of readTable({ ...from, columns: PULSATOR_COLUMNS }, text)) {
    const sourceId = row.sourceId('source_id');
    const epoch = row.float('epoch_g');
    if (sourceId === null) continue;
    out.set(sourceId, { periodDays: row.float('pf') ?? row.float('p1_o'), maximumJd: epoch === null ? null : GAIA_EPOCH_ZERO_BJD + epoch });
  }
  return out;
}

const pulsatorSource = (file: string) => defineSource({
  file,
  hint: 'Re-run `pnpm run refresh:gaia-pulsators`.',
  parse: (input) => parseGaiaPulsators(input.text(), input),
});

export const GAIA_VARI_CEPHEID = pulsatorSource(DATA_FILES.gaiaVariCepheid);
export const GAIA_VARI_RRLYRAE = pulsatorSource(DATA_FILES.gaiaVariRrlyrae);
