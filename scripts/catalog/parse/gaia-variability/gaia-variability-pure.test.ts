import { describe, expect, it } from 'vitest';

import {
  VAR_TYPE_CEPHEID, VAR_TYPE_DSCT, VAR_TYPE_ECLIPSING, VAR_TYPE_MIRA, VAR_TYPE_OTHER, VAR_TYPE_RR_LYRAE, VAR_TYPE_SEMIREGULAR,
} from '../../../../src/catalog-format/record/catalog-pure';
import { rielloGMinusV } from '../../photometry/v-magnitude-pure';
import { enterPhase } from '../../record/record-phase';
import { makeStar } from '../star-fixture';
import { GAIA_VARI_TABLES, fillGaiaVariability, vSwing, type GaiaVariTable } from './gaia-variability-pure';
import { GAIA_VARI_MS_OSCILLATOR, GAIA_VARI_SUMMARY, parseLightRanges, parsePeriods, type LightRange } from './gaia-variability-source';

const range = (bright: readonly [number, number, number], faint: readonly [number, number, number]): LightRange => ({
  brightest: { gMag: bright[0], bpMag: bright[1], rpMag: bright[2] },
  faintest: { gMag: faint[0], bpMag: faint[1], rpMag: faint[2] },
});
const HALF_MAG = range([8, 8.5, 7.5], [8.5, 9, 8]);

const ALL = { has: () => true };
const NONE_DIMMED = { dustDimmed: () => null };

function fill(
  stars: readonly ReturnType<typeof makeStar>[],
  periods: Partial<Record<GaiaVariTable, readonly (readonly [string, number])[]>>,
  { ranges = HALF_MAG, dimmed = false }: { ranges?: LightRange; dimmed?: boolean } = {},
) {
  const tables = Object.fromEntries(GAIA_VARI_TABLES.map((t) => [t, new Map(periods[t] ?? [])])) as Record<GaiaVariTable, Map<string, number>>;
  return fillGaiaVariability(
    enterPhase('sorted', stars), { periods: tables, ranges: { get: () => ranges } as unknown as ReadonlyMap<string, LightRange> },
    dimmed ? { dustDimmed: () => ({ maxV: null, published: {} }) } : NONE_DIMMED, ALL,
  );
}

describe('vSwing', () => {
  it('is the faint end\'s V less the bright end\'s, each at its own colour', () => {
    const swing = vSwing(range([8, 8.5, 7.5], [9, 9.8, 8.2]));
    expect(swing).toBeCloseTo(1 - rielloGMinusV(1.6) + rielloGMinusV(1), 12);
  });

  it('is null where either end is outside the relation, or the star does not fade', () => {
    expect(vSwing(range([3.9, 4, 3], [5, 5.5, 4.5]))).toBeNull();
    expect(vSwing(range([8, 8.5, 7.5], [9, 14, 8]))).toBeNull();
    expect(vSwing(range([8, 8.5, 7.5], [8, 8.5, 7.5]))).toBeNull();
  });
});

describe('fillGaiaVariability', () => {
  it.each([
    ['cepheid', VAR_TYPE_CEPHEID, false],
    ['rrlyrae', VAR_TYPE_RR_LYRAE, false],
    ['eclipsing_binary', VAR_TYPE_ECLIPSING, true],
    ['long_period_variable', VAR_TYPE_SEMIREGULAR, false],
    ['ms_oscillator', VAR_TYPE_DSCT, false],
    ['rotation_modulation', VAR_TYPE_OTHER, false],
  ] as const)('gives a %s star its class, and only an eclipsing one the close-pair mark', (table, varType, pairComponent) => {
    const { records: [star], counts } = fill([makeStar({ gaiaSourceId: '1' })], { [table]: [['1', 2.5]] });
    expect(star).toMatchObject({ periodDays: 2.5, varType, pairComponent, variabilityFrom: 'gaia' });
    expect(star.amplitudeMag).toBeCloseTo(0.5, 12);
    expect(counts.gaiaVariable[table]).toBe(1);
  });

  it('keeps every field GCVS gave a star it gives a period', () => {
    const gcvs = { gaiaSourceId: '1', periodDays: 332, amplitudeMag: 8.1, varType: VAR_TYPE_MIRA, pairComponent: false };
    const { records: [star], counts } = fill([makeStar(gcvs)], { eclipsing_binary: [['1', 2.5]] });
    expect(star).toMatchObject({ ...gcvs, variabilityFrom: 'gcvs' });
    expect(counts.gaiaVariableGcvsKept).toBe(1);
  });

  it('keeps the close-pair mark of a star GCVS names with no period, under Gaia\'s class', () => {
    const { records: [star] } = fill([makeStar({ gaiaSourceId: '1', pairComponent: true, gcvsName: 'AB Cet' })], { ms_oscillator: [['1', 0.1]] });
    expect(star).toMatchObject({ varType: VAR_TYPE_DSCT, pairComponent: true, gcvsName: 'AB Cet' });
  });

  it('reads the tables in order, the first holding the source deciding', () => {
    const { records: [star] } = fill([makeStar({ gaiaSourceId: '1' })], { rotation_modulation: [['1', 9]], eclipsing_binary: [['1', 2]] });
    expect(star).toMatchObject({ periodDays: 2, varType: VAR_TYPE_ECLIPSING });
  });

  it('ships no variability without a swing, for a dust-dimmed star, or for a star Gaia gives none', () => {
    const steady = { periodDays: 0, amplitudeMag: 0, variabilityFrom: null };
    const noSwing = fill([makeStar({ gaiaSourceId: '1' })], { ms_oscillator: [['1', 0.1]] }, { ranges: range([3, 3, 3], [4, 4, 4]) });
    expect(noSwing.records[0]).toMatchObject(steady);
    expect(noSwing.counts.gaiaVariableNoSwing.ms_oscillator).toBe(1);
    const dimmed = fill([makeStar({ gaiaSourceId: '1' })], { long_period_variable: [['1', 47]] }, { dimmed: true });
    expect(dimmed.records[0]).toMatchObject(steady);
    expect(dimmed.counts.gaiaVariableDustDimmed).toBe(1);
    expect(fill([makeStar({ gaiaSourceId: null }), makeStar({ gaiaSourceId: '2' })], {}).records).toMatchObject([steady, steady]);
  });

  it('refuses a record whose source the pull never asked for, and a period with no light range', () => {
    const periods = Object.fromEntries(GAIA_VARI_TABLES.map((t) => [t, new Map([['1', 2]])])) as Record<GaiaVariTable, Map<string, number>>;
    const stars = () => enterPhase('sorted', [makeStar({ gaiaSourceId: '1' })]);
    expect(() => fillGaiaVariability(stars(), { periods, ranges: new Map([['1', HALF_MAG]]) }, NONE_DIMMED, new Set())).toThrow('1 records bind a Gaia source');
    expect(() => fillGaiaVariability(stars(), { periods, ranges: new Map() }, NONE_DIMMED, ALL)).toThrow('no vari_summary row');
  });
});

describe('the sources', () => {
  it('read each end of the light range, and a frequency as a period, an empty one left out', () => {
    const summary = 'source_id\tmin_mag_g_fov\tmax_mag_g_fov\tmin_mag_bp\tmax_mag_bp\tmin_mag_rp\tmax_mag_rp\n7\t8\t8.5\t8.5\t9\t7.5\t8\n';
    expect([...parseLightRanges(summary, GAIA_VARI_SUMMARY)]).toEqual([['7', HALF_MAG]]);
    const periods = parsePeriods('source_id\tfrequency1\n7\t4\n8\t\n', GAIA_VARI_MS_OSCILLATOR, 'frequency1', (f) => 1 / f);
    expect([...periods]).toEqual([['7', 0.25]]);
  });
});
