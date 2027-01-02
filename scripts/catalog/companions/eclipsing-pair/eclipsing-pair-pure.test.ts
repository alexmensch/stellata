import { describe, expect, it } from 'vitest';

import {
  COINCIDENCE_RATE, coincidenceOdds, eclipseVerdicts, type DrawnOrbit, type ListedPair,
} from './eclipsing-pair-pure';

const YEAR = 365.25;
const STAR = 1;

function orbit(systemId: string, periodDays: number, over: Partial<DrawnOrbit> = {}): DrawnOrbit {
  return { systemId, wdsId: systemId.slice(0, 10), ends: [STAR, 2], periodDays, gaiaEclipsing: false, ...over };
}

/** Unrelated orbits, evenly spread in log period from 0.1 d to about 2,700 yr. */
const UNRELATED = Array.from({ length: 2000 }, (_, i) =>
  orbit(`99999+9999-${i}`, 0.1 * 10 ** (i / 286), { ends: [1000 + 2 * i, 1001 + 2 * i] }));

function verdict(periodDays: number, own: readonly DrawnOrbit[], listed: readonly ListedPair[] = []) {
  const [v, ...rest] = eclipseVerdicts([{ record: STAR, periodDays }], [...own, ...UNRELATED], () => listed);
  expect(rest).toEqual([]);
  return { settledBy: v.settledBy, orbit: v.orbit?.systemId ?? null, byPeriod: v.byPeriod?.systemId ?? null };
}

const flagged = (periodDays: number): ListedPair => ({ periodDays, eclipsing: true });
const unflagged = (periodDays: number): ListedPair => ({ periodDays, eclipsing: false });

describe('eclipseVerdicts', () => {
  it('takes the MSC flag on the drawn pair of its period, whatever either letters it (Algol)', () => {
    const own = [orbit('03082+4057-Aa,Ab', 680.168), orbit('03082+4057-Aa1,2', 2.867328)];
    expect(verdict(2.8673043, own, [unflagged(680.1), flagged(2.865)]))
      .toEqual({ settledBy: 'msc', orbit: '03082+4057-Aa1,2', byPeriod: '03082+4057-Aa1,2' });
  });

  it('names no companion where the flag is on a pair not drawn (Wurren)', () => {
    const own = [orbit('01084-5515-AB', 289.6 * YEAR)];
    expect(verdict(1.6697671, own, [unflagged(289.6 * YEAR), flagged(1.669)]))
      .toEqual({ settledBy: 'msc', orbit: null, byPeriod: null });
  });

  it('takes Gaia\'s eclipsing solution where the MSC flags no drawn pair (V0392 And)', () => {
    const own = [orbit('23388+4424-Aa,Ab', 4.04628, { gaiaEclipsing: true })];
    expect(verdict(4.046275, own)).toMatchObject({ settledBy: 'gaia', orbit: '23388+4424-Aa,Ab' });
  });

  it('with no flag, takes the companion of the nearest period (Menkalinan)', () => {
    expect(verdict(3.960036, [orbit('05595+4457-Aa,Ab', 3.96)]))
      .toEqual({ settledBy: 'period', orbit: '05595+4457-Aa,Ab', byPeriod: '05595+4457-Aa,Ab' });
  });

  it('with no flag, names none where the only orbit is no nearer than chance (CI Ant)', () => {
    expect(verdict(0.326937, [orbit('10177-3452-AB', 1600 * YEAR)]))
      .toEqual({ settledBy: 'period', orbit: null, byPeriod: null });
  });

  it('with no flag, names none where a known companion not drawn is nearer', () => {
    expect(verdict(5, [orbit('00000+0000-Aa,Ab', 5.004)], [unflagged(5.0), unflagged(5.004)]))
      .toMatchObject({ settledBy: 'period', orbit: null });
  });

  it('lets the flag decide against the period, and keeps what the period said', () => {
    const own = [orbit('00000+0000-AB', 100), orbit('00000+0000-Aa,Ab', 3)];
    expect(verdict(100, own, [flagged(3), unflagged(100)]))
      .toEqual({ settledBy: 'msc', orbit: '00000+0000-Aa,Ab', byPeriod: '00000+0000-AB' });
  });

  it('reads the star at either end of the pair, and skips a star on no drawn orbit', () => {
    const swapped = orbit('00000+0000-AB', 3, { ends: [2, STAR] });
    expect(verdict(3, [swapped]).orbit).toBe('00000+0000-AB');
    expect(eclipseVerdicts([{ record: STAR, periodDays: 3 }], UNRELATED, () => [])).toEqual([]);
  });
});

describe('coincidenceOdds', () => {
  const own = orbit('00000+0000-AB', 10);
  const all = [own, ...UNRELATED];

  it('is the share of other orbits lying as near, over every try', () => {
    const atTwice = UNRELATED.filter((o) => Math.abs(Math.log(o.periodDays / 20)) <= Math.log(2)).length / UNRELATED.length;
    expect(coincidenceOdds(own, 20, 1, all)).toBeCloseTo(atTwice, 12);
    expect(coincidenceOdds(own, 20, 2, all)).toBeCloseTo(1 - (1 - atTwice) ** 2, 12);
    expect(atTwice).toBeGreaterThan(COINCIDENCE_RATE);
  });

  it('never calls a match proven with no other orbit to weigh it against', () => {
    expect(coincidenceOdds(own, 10, 1, [own])).toBe(1);
  });
});
