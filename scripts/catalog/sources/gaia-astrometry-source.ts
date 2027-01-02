// Gaia DR3 astrometry: the row schema, its parse, and the declared table.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../util/sources/source';
import {
  sourceRowRef, type RowKeyed, type OneRowRef,
} from '../../util/sources/row-ref-pure';
import { readTable, tableLineReader, type TableRow } from '../../util/tsv/table-pure';

/** A solution that fits parallax and proper motion, with the colour its fit used: measured for a 5p, fitted for a 6p. */
export type GaiaFittedSolution =
  | { readonly kind: 'five-parameter'; readonly nuEffUsedInAstrometry: number }
  | { readonly kind: 'six-parameter'; readonly pseudocolour: number };

export type GaiaSolution = { readonly kind: 'two-parameter' } | GaiaFittedSolution;

/** One row of `data/gaia/gaia_dr3_astrometry.tsv`, ra/dec at J2016.0; which fit it carries is `solution`. */
export interface GaiaAstrometryRow {
  solution: GaiaSolution;
  eclLatDeg: number;
  raDeg: number;
  decDeg: number;
  parallaxMas: number | null;
  parallaxErrorMas: number | null;
  pmraMasyr: number | null;
  pmdecMasyr: number | null;
  pmraErrorMasyr: number | null;
  pmdecErrorMasyr: number | null;
  ruwe: number | null;
  ipdFracMultiPeak: number | null;
  gMag: number | null;
  bpMag: number | null;
  rpMag: number | null;
  /** Epoch of ra/dec, Julian years: 2016.0 throughout DR3. */
  refEpoch: number;
  /** DR3 `radial_velocity` (km/s), the RVS median. Null on the ~2/3 of
   *  sources RVS did not reach — magnitude-limited to G_RVS ≲ 14. */
  radialVelocityKmS: number | null;
  /** DR3 `radial_velocity_error` (km/s) — the uncertainty on that median.
   *  Non-null wherever `radial_velocity` is, in the published catalogue. */
  radialVelocityErrorKmS: number | null;
  /** The row of whichever Gaia file supplied it: the catalogue table, or the
   *  magnitude pull for a source only that term admitted. */
  ref: OneRowRef<string>;
}

const ASTROMETRY_COLUMNS = [
  'source_id', 'ra', 'dec', 'parallax', 'parallax_error', 'pmra', 'pmra_error', 'pmdec', 'pmdec_error',
  'ref_epoch', 'ruwe', 'ipd_frac_multi_peak', 'astrometric_params_solved', 'nu_eff_used_in_astrometry',
  'pseudocolour', 'ecl_lat', 'phot_g_mean_mag', 'phot_bp_mean_mag', 'phot_rp_mean_mag', 'radial_velocity',
  'radial_velocity_error',
] as const;

type AstrometryRow = TableRow<(typeof ASTROMETRY_COLUMNS)[number]>;

/** DR3's `astrometric_params_solved` (3, 31, 95) with the colour its fit used; a row the release cannot publish throws. */
function parseSolution(row: AstrometryRow, sourceId: string): GaiaSolution {
  const solved = row.float('astrometric_params_solved');
  const nu = row.float('nu_eff_used_in_astrometry');
  const pseudocolour = row.float('pseudocolour');
  const fitted = row.float('parallax') !== null;
  if (solved === 3 && !fitted) return { kind: 'two-parameter' };
  if (solved === 31 && fitted && nu !== null) return { kind: 'five-parameter', nuEffUsedInAstrometry: nu };
  if (solved === 95 && fitted && pseudocolour !== null) return { kind: 'six-parameter', pseudocolour };
  throw new Error(
    `Gaia DR3 ${sourceId}: astrometric_params_solved ${solved ?? 'null'} with parallax ${fitted ? 'present' : 'absent'}, `
    + `nu_eff_used_in_astrometry ${nu ?? 'null'} and pseudocolour ${pseudocolour ?? 'null'} names no DR3 solution`,
  );
}

/** source_id stays a string — Gaia IDs exceed Number.MAX_SAFE_INTEGER, so a
 *  numeric parse would corrupt the key. */
function keyedRow(
  row: AstrometryRow, from: RowKeyed<string>, keep?: ReadonlySet<string>,
): [sourceId: string, row: GaiaAstrometryRow] | null {
  const sourceId = row.sourceId('source_id');
  if (sourceId === null) return null;
  if (keep && !keep.has(sourceId)) return null;
  const raDeg = row.float('ra');
  const decDeg = row.float('dec');
  const refEpoch = row.float('ref_epoch');
  if (raDeg === null || decDeg === null || refEpoch === null) return null;
  const eclLatDeg = row.float('ecl_lat');
  if (eclLatDeg === null) throw new Error(`Gaia DR3 ${sourceId}: a position with no ecl_lat`);
  return [sourceId, {
    solution: parseSolution(row, sourceId),
    eclLatDeg,
    raDeg,
    decDeg,
    parallaxMas: row.float('parallax'),
    parallaxErrorMas: row.float('parallax_error'),
    pmraMasyr: row.float('pmra'),
    pmdecMasyr: row.float('pmdec'),
    pmraErrorMasyr: row.float('pmra_error'),
    pmdecErrorMasyr: row.float('pmdec_error'),
    ruwe: row.float('ruwe'),
    ipdFracMultiPeak: row.float('ipd_frac_multi_peak'),
    gMag: row.float('phot_g_mean_mag'),
    bpMag: row.float('phot_bp_mean_mag'),
    rpMag: row.float('phot_rp_mean_mag'),
    refEpoch,
    radialVelocityKmS: row.float('radial_velocity'),
    radialVelocityErrorKmS: row.float('radial_velocity_error'),
    ref: sourceRowRef(from, sourceId),
  }];
}

/** Line-fed, so a streaming read over the magnitude pull folds rows exactly
 *  as the whole-text parse does, handing each to `onRow` without holding the
 *  table. `keep` filters to a subset. */
export function gaiaAstrometryLineReader(
  from: Declared & RowKeyed<string>,
  onRow: (sourceId: string, row: GaiaAstrometryRow) => void,
  keep?: ReadonlySet<string>,
): (raw: string) => void {
  return tableLineReader({ ...from, columns: ASTROMETRY_COLUMNS }, (row) => {
    const keyed = keyedRow(row, from, keep);
    if (keyed !== null) onRow(...keyed);
  });
}

/** One pass, a row at a time: a reader that needs the table held builds its own map. */
export function* gaiaAstrometryRows(
  text: string, from: Declared & RowKeyed<string>,
): Generator<[sourceId: string, row: GaiaAstrometryRow]> {
  for (const row of readTable({ ...from, columns: ASTROMETRY_COLUMNS }, text)) {
    const keyed = keyedRow(row, from);
    if (keyed !== null) yield keyed;
  }
}

export const GAIA_ASTROMETRY = defineSource({
  file: DATA_FILES.gaiaAstrometry,
  hint: 'Re-run `pnpm run refresh:gaia-astrometry`.',
  rowKey: { id: 'gaia-dr3-astrometry', cardinality: 'one', text: (sourceId: string) => sourceId },
  parse: (input): Generator<[sourceId: string, row: GaiaAstrometryRow]> => gaiaAstrometryRows(input.text(), GAIA_ASTROMETRY),
});
