// Gaia DR3's variability summary and its four request-scoped period tables, declared, each read by source.

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import type { GaiaPhotometry } from '../../photometry/gaia-photometry/gaia-photometry-pure';

/** A source's G, BP and RP, each at its own brightest and at its own faintest. */
export interface LightRange {
  readonly brightest: GaiaPhotometry;
  readonly faintest: GaiaPhotometry;
}

const RANGE_COLUMNS = [
  'source_id', 'min_mag_g_fov', 'max_mag_g_fov', 'min_mag_bp', 'max_mag_bp', 'min_mag_rp', 'max_mag_rp',
] as const;

export function parseLightRanges(text: string, from: Declared): Map<string, LightRange> {
  const out = new Map<string, LightRange>();
  for (const row of readTable({ ...from, columns: RANGE_COLUMNS }, text)) {
    const sourceId = row.sourceId('source_id');
    if (sourceId === null) continue;
    out.set(sourceId, {
      brightest: { gMag: row.float('min_mag_g_fov'), bpMag: row.float('min_mag_bp'), rpMag: row.float('min_mag_rp') },
      faintest: { gMag: row.float('max_mag_g_fov'), bpMag: row.float('max_mag_bp'), rpMag: row.float('max_mag_rp') },
    });
  }
  return out;
}

/** source_id → period in days, a source whose cell is empty left out. */
export function parsePeriods(text: string, from: Declared, column: string, daysOf: (value: number) => number): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of readTable({ ...from, columns: ['source_id', column] }, text)) {
    const sourceId = row.sourceId('source_id');
    const value = row.float(column);
    if (sourceId !== null && value !== null) out.set(sourceId, daysOf(value));
  }
  return out;
}

const HINT = 'Re-run `pnpm run refresh:gaia-variability`.';
const ofFrequency = (perDay: number): number => 1 / perDay;

const periodSource = (file: string, column: string, daysOf: (value: number) => number) => defineSource({
  file, hint: HINT, parse: (input) => parsePeriods(input.text(), input, column, daysOf),
});

export const GAIA_VARI_SUMMARY = defineSource({
  file: DATA_FILES.gaiaVariSummary, hint: HINT, parse: (input) => parseLightRanges(input.text(), input),
});
export const GAIA_VARI_ECLIPSING_BINARY = periodSource(DATA_FILES.gaiaVariEclipsingBinary, 'frequency', ofFrequency);
export const GAIA_VARI_LONG_PERIOD_VARIABLE = periodSource(DATA_FILES.gaiaVariLongPeriodVariable, 'frequency', ofFrequency);
export const GAIA_VARI_MS_OSCILLATOR = periodSource(DATA_FILES.gaiaVariMsOscillator, 'frequency1', ofFrequency);
export const GAIA_VARI_ROTATION_MODULATION = periodSource(DATA_FILES.gaiaVariRotationModulation, 'best_rotation_period', (days) => days);
