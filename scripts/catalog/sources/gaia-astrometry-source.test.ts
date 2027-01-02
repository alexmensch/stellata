import { describe, it, expect } from 'vitest';
import {
  GAIA_ASTROMETRY, gaiaAstrometryLineReader, parseGaiaAstrometryTsv, type GaiaAstrometryRow,
} from './gaia-astrometry-source';
import { MAGNITUDE_PULL } from '../membership/magnitude-term/magnitude-pull-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

const COLUMNS = [
  'source_id', 'ra', 'ra_error', 'dec', 'dec_error', 'parallax', 'parallax_error', 'pmra', 'pmra_error', 'pmdec', 'pmdec_error',
  'ref_epoch', 'ruwe', 'ipd_frac_multi_peak', 'astrometric_params_solved', 'nu_eff_used_in_astrometry', 'pseudocolour', 'ecl_lat',
  'phot_g_mean_mag', 'phot_bp_mean_mag', 'phot_rp_mean_mag', 'radial_velocity', 'radial_velocity_error',
] as const;

const HEADER = COLUMNS.join('\t');

/** A line with the named cells set and every other cell empty. */
function line(cells: Partial<Record<(typeof COLUMNS)[number], string>>): string {
  return COLUMNS.map((c) => cells[c] ?? '').join('\t');
}

const FIVE_PAR = line({
  source_id: '123', ra: '100.5', ra_error: '0.1', dec: '-20.25', dec_error: '0.1', parallax: '50.0', parallax_error: '0.1',
  pmra: '10.5', pmra_error: '0.1', pmdec: '-3.5', pmdec_error: '0.1', ref_epoch: '2016.0', ruwe: '1.2', ipd_frac_multi_peak: '0',
  astrometric_params_solved: '31', nu_eff_used_in_astrometry: '1.5432', ecl_lat: '-43.123456',
  phot_g_mean_mag: '8.0', phot_bp_mean_mag: '8.6', phot_rp_mean_mag: '7.3', radial_velocity: '-110.51', radial_velocity_error: '0.22',
});
const TWO_PAR = line({ source_id: '456', ra: '200.0', dec: '30.0', ref_epoch: '2016.0', astrometric_params_solved: '3', ecl_lat: '12.5', phot_g_mean_mag: '9.0' });
const SIX_PAR = line({
  source_id: '789', ra: '1.0', dec: '2.0', parallax: '3.0', parallax_error: '0.3', ref_epoch: '2016.0',
  astrometric_params_solved: '95', pseudocolour: '1.4012', ecl_lat: '1.0',
});

function streamed(lines: readonly string[], keep: ReadonlySet<string>): Map<string, GaiaAstrometryRow> {
  const rows = new Map<string, GaiaAstrometryRow>();
  const read = gaiaAstrometryLineReader(MAGNITUDE_PULL, (sourceId, row) => rows.set(sourceId, row), keep);
  for (const l of lines) read(l);
  return rows;
}

describe('gaia-astrometry-source', () => {
  it('parseGaiaAstrometryTsv decodes rows and null cells, each solution with the colour its fit used', () => {
    const map = parseGaiaAstrometryTsv([HEADER, FIVE_PAR, TWO_PAR, SIX_PAR, ''].join('\n'), GAIA_ASTROMETRY);
    expect(map.size).toBe(3);
    expect(map.get('123')).toEqual({
      solution: { kind: 'five-parameter', nuEffUsedInAstrometry: 1.5432 }, eclLatDeg: -43.123456,
      raDeg: 100.5, decDeg: -20.25,
      parallaxMas: 50.0, parallaxErrorMas: 0.1,
      pmraMasyr: 10.5, pmdecMasyr: -3.5, pmraErrorMasyr: 0.1, pmdecErrorMasyr: 0.1,
      ruwe: 1.2, ipdFracMultiPeak: 0,
      gMag: 8.0, bpMag: 8.6, rpMag: 7.3,
      refEpoch: 2016,
      radialVelocityKmS: -110.51,
      radialVelocityErrorKmS: 0.22,
      ref: sourceRowRef(GAIA_ASTROMETRY, '123'),
    });
    expect(map.get('456')).toEqual({
      solution: { kind: 'two-parameter' }, eclLatDeg: 12.5,
      raDeg: 200.0, decDeg: 30.0,
      parallaxMas: null, parallaxErrorMas: null,
      pmraMasyr: null, pmdecMasyr: null, pmraErrorMasyr: null, pmdecErrorMasyr: null,
      ruwe: null, ipdFracMultiPeak: null,
      gMag: 9.0, bpMag: null, rpMag: null,
      refEpoch: 2016,
      radialVelocityKmS: null,
      radialVelocityErrorKmS: null,
      ref: sourceRowRef(GAIA_ASTROMETRY, '456'),
    });
    expect(map.get('789')?.solution).toEqual({ kind: 'six-parameter', pseudocolour: 1.4012 });
  });

  it('stops on a row whose solution, parallax and colour disagree, or a position with no ecliptic latitude', () => {
    const parse = (row: string) => () => parseGaiaAstrometryTsv([HEADER, row].join('\n'), GAIA_ASTROMETRY);
    expect(parse(FIVE_PAR.replace('\t31\t1.5432\t', '\t31\t\t'))).toThrow(/123: astrometric_params_solved 31 .* names no DR3 solution/);
    expect(parse(FIVE_PAR.replace('\t31\t', '\t3\t'))).toThrow(/names no DR3 solution/);
    expect(parse(SIX_PAR.replace('\t95\t', '\t63\t'))).toThrow(/names no DR3 solution/);
    expect(parse(TWO_PAR.replace('\t12.5\t', '\t\t'))).toThrow(/456: a position with no ecl_lat/);
  });

  it('parseGaiaAstrometryTsv skips a row with no position or epoch', () => {
    const map = parseGaiaAstrometryTsv([
      HEADER,
      TWO_PAR,
      TWO_PAR.replace('456\t200.0', '457\t'),
      line({ source_id: '458', ra: '10', dec: '20', astrometric_params_solved: '3', ecl_lat: '1' }),
    ].join('\n'), GAIA_ASTROMETRY);
    expect([...map.keys()]).toEqual(['456']);
  });

  it('parseGaiaAstrometryTsv throws on a missing column', () => {
    expect(() => parseGaiaAstrometryTsv('source_id\tra\tdec\n', GAIA_ASTROMETRY)).toThrow(/missing required columns/);
  });

  it('gaiaAstrometryLineReader keeps only the requested sources', () => {
    const map = streamed([HEADER, FIVE_PAR, TWO_PAR], new Set(['456']));
    expect([...map.keys()]).toEqual(['456']);
    expect(map.get('456')?.raDeg).toBe(200.0);
  });

  it('gaiaAstrometryLineReader hands every row on, and the whole-text parse folds the same rows', () => {
    const lines = [HEADER, FIVE_PAR, TWO_PAR, SIX_PAR];
    const seen = new Map<string, unknown>();
    const read = gaiaAstrometryLineReader(GAIA_ASTROMETRY, (sourceId, row) => seen.set(sourceId, row));
    for (const l of lines) read(l);
    expect(seen).toEqual(parseGaiaAstrometryTsv(lines.join('\n'), GAIA_ASTROMETRY));
  });

  it('gaiaAstrometryLineReader resolves source_id by name, not by position', () => {
    const swap = (l: string): string => {
      const [a, b, ...rest] = l.split('\t');
      return [b, a, ...rest].join('\t');
    };
    expect(streamed([swap(HEADER), swap(FIVE_PAR)], new Set(['123'])).get('123')?.raDeg).toBe(100.5);
  });
});
