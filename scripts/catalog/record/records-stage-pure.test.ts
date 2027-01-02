import { describe, expect, it } from 'vitest';

import { apsisCoverageSummary, recordsCounts, wireVariability } from './records-stage-pure';
import { enterPhase } from './record-phase';
import { J2000_JD } from '../../../src/astro-core/astronomy-constants';
import { NO_PHASE, VAR_TYPE_DSCT, VAR_TYPE_ECLIPSING, VAR_TYPE_UNKNOWN } from '../../../src/catalog-format/record/catalog-pure';

const record = (gaiaSourceId: string | null, periodDays = 0, amplitudeMag = 0, varType: number = VAR_TYPE_UNKNOWN) => (
  { gaiaSourceId, periodDays, amplitudeMag, varType, maximum: null });

describe('wireVariability', () => {
  it('writes only a record with both a period and an amplitude', () => {
    const none = { ampUnits: 0, periodDays: 0, phaseAtJ2000: NO_PHASE };
    expect(wireVariability({ periodDays: 332, amplitudeMag: 6.2, maximum: null })).toEqual({ ampUnits: 6200, periodDays: 332, phaseAtJ2000: NO_PHASE });
    expect(wireVariability({ periodDays: 332, amplitudeMag: 0, maximum: null })).toEqual(none);
    expect(wireVariability({ periodDays: Number.NaN, amplitudeMag: 1, maximum: { jd: J2000_JD, from: 'gcvs' } })).toEqual(none);
  });

  it('keeps the shortest periods and smallest amplitudes variable', () => {
    expect(wireVariability({ periodDays: 0.0043, amplitudeMag: 0.004, maximum: null }))
      .toEqual({ ampUnits: 4, periodDays: Math.fround(0.0043), phaseAtJ2000: NO_PHASE });
  });

  it('forms the phase from the period as stored, so it is exact at the anchor', () => {
    const maximum = { jd: 2_442_923.4193, from: 'gcvs' } as const;
    const { periodDays, phaseAtJ2000 } = wireVariability({ periodDays: 0.56686776, amplitudeMag: 1.06, maximum });
    const atAnchor = phaseAtJ2000 + (maximum.jd - J2000_JD) / periodDays;
    expect(Math.abs(atAnchor - Math.round(atAnchor))).toBeLessThan(1e-9);
  });
});

describe('recordsCounts', () => {
  it('tallies variability, Gaia binding and Apsis / GSPC reach over the records', () => {
    const apsis = new Map([
      ['1', { teffGspphot: 5800, teffGspspec: null }],
      ['2', { teffGspphot: null, teffGspspec: null }],
    ]);
    const counts = recordsCounts(
      enterPhase('sorted', [
        record(null, 0.031, 1, VAR_TYPE_DSCT), record('1'), record('2', 0.0313, 0.01, VAR_TYPE_DSCT),
        record('3'), record(null, 0.031, 0.5, VAR_TYPE_DSCT), record(null, 2.87, 1.3, VAR_TYPE_ECLIPSING),
      ]),
      apsis, new Map([['1', 0]]), 2,
    );
    expect(counts).toEqual({
      recordCount: 6,
      recordsInFirstChunk: 2,
      apsisSourcesUnpulled: 1,
      gspcSourcesUnpulled: 2,
      variableCount: 4,
      pulsatingCount: 3,
      distinctPeriods: {
        unknown: 0, pulsating: 0, eclipsing: 1, other: 0, mira: 0, semiregular: 0, cepheid: 0, rrlyrae: 0, dsct: 2,
        ellipsoidal: 0,
      },
      gaiaSourceIdResolved: 3,
      apsisMatched: 2,
      apsisTeffEither: 1,
    });
    expect(apsisCoverageSummary(counts)).toBe(
      'Gaia DR3 Apsis: 2 / 6 records matched (33.3%), Teff (gspphot OR gspspec) on 1 (16.7%)',
    );
  });

  it('summarises an empty record set as n/a, never 0.0% or NaN%', () => {
    expect(apsisCoverageSummary(recordsCounts(enterPhase('sorted', []), new Map(), new Map(), 0))).toBe(
      'Gaia DR3 Apsis: 0 / 0 records matched (n/a), Teff (gspphot OR gspspec) on 0 (n/a)',
    );
  });
});
