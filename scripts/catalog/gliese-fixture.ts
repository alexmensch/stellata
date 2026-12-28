// Test-only V/70A table text and GlieseRow builder. See README.md.

import { sourceRowRef } from '../util/sources/row-ref-pure';
import { GLIESE_COLUMNS, type GlieseRow, type V70aAstrometry } from './gliese-parse-pure';
import { GLIESE } from './gliese-source';

/** A row keyed `key` with every nullable column absent, so a suite states
 *  only the columns its assertion turns on. */
export function glieseRow(key: string, overrides: Partial<GlieseRow> = {}): GlieseRow {
  return {
    name: `Gl ${key}`, comp: '', vMag: null, bMinusV: null, spectral: null,
    parallax: null, hd: null, astrometryB1950: null,
    ref: sourceRowRef(GLIESE, key),
    ...overrides,
  };
}

/** Rows are tab-joined cells in `GLIESE_COLUMNS` order; a row may stop short. */
export function glieseTsv(...rows: readonly string[]): string {
  return [GLIESE_COLUMNS.join('\t'), ...rows].join('\n') + '\n';
}

/** Gl 863.1 A (HIP 111293) as V/70A prints it, with Gaia DR3's J2016 position
 *  for the same star, which Gaia measures without a parallax. */
export const GL_863_1_A: {
  readonly key: string;
  readonly parallax: { readonly mas: number; readonly errMas: number };
  readonly astrometryB1950: V70aAstrometry;
  readonly gaiaJ2016: { readonly raDeg: number; readonly decDeg: number };
} = {
  key: '863.1A',
  parallax: { mas: 45.8, errMas: 3.0 },
  astrometryB1950: { raB1950Deg: 337.708, decB1950Deg: 53.535, pmArcsecYr: 1.318, pmPaDeg: 86.1 },
  gaiaJ2016: { raDeg: 338.246818243, decDeg: 53.795087217 },
};

export const GL_863_1_A_TSV_ROW = [
  'Gl 863.1', 'A', '10.84', '', '', String(GL_863_1_A.parallax.mas), String(GL_863_1_A.parallax.errMas), '', '',
  String(GL_863_1_A.astrometryB1950.raB1950Deg), String(GL_863_1_A.astrometryB1950.decB1950Deg),
  String(GL_863_1_A.astrometryB1950.pmArcsecYr), String(GL_863_1_A.astrometryB1950.pmPaDeg),
].join('\t');
