// Gaia DR3's two pulsator tables, declared, each read as the time of maximum per source.

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';

const PULSATOR_COLUMNS = ['source_id', 'epoch_g'] as const;

/** `epoch_g` counts days from this barycentric Julian Date. */
const GAIA_EPOCH_ZERO_BJD = 2_455_197.5;

/** source_id → the Julian Date of a G-band maximum. */
export function parseGaiaMaxima(text: string, from: Declared): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of readTable({ ...from, columns: PULSATOR_COLUMNS }, text)) {
    const sourceId = row.sourceId('source_id');
    const epoch = row.float('epoch_g');
    if (sourceId !== null && epoch !== null) out.set(sourceId, GAIA_EPOCH_ZERO_BJD + epoch);
  }
  return out;
}

const maximaSource = (file: string) => defineSource({
  file,
  hint: 'Re-run `pnpm run refresh:gaia-pulsators`.',
  parse: (input) => parseGaiaMaxima(input.text(), input),
});

export const GAIA_VARI_CEPHEID = maximaSource(DATA_FILES.gaiaVariCepheid);
export const GAIA_VARI_RRLYRAE = maximaSource(DATA_FILES.gaiaVariRrlyrae);
