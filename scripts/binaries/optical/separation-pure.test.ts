import { describe, expect, it } from 'vitest';
import { AU_PER_PC } from '../../../src/astro-core/astronomy-constants';
import { calibrateGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { glieseRow } from '../../catalog/gliese-fixture';
import { GAIA_ASTROMETRY, type GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { measured } from '../astrometry/astrometry-fixture';
import { UNRESOLVED_ASTROMETRY, type MeasuredAstrometry } from '../astrometry/routes-pure';
import { wdsPair } from '../../wds/wds-fixture';
import type { Parallax } from '../astrometry/parallax-pure';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import { evidence, gaiaRow, plx, type Case } from './evidence-fixture';
import { DECISIVE_GAP_SIGMA, disturbedGapTestimony, pairBeyondSeparationLimit, parallaxGapTestimony, separationAu, separationExceedsLimit, separationTestimony, sigmaApart } from './separation-pure';

describe('separation geometry', () => {
  it('counts the gap in σ of the combined error, a missing one read as none and no gap as 0', () => {
    expect(sigmaApart(plx(10.0, 0.3), plx(9.0, 0.4))).toBeCloseTo(2.0, 9);
    expect(sigmaApart(plx(10.0, null), plx(9.0, 0.5))).toBeCloseTo(2.0, 9);
    expect([sigmaApart(plx(10.0, null), plx(9.0, null)), sigmaApart(plx(10.0, null), plx(10.0, null))]).toEqual([Infinity, 0]);
  });

  it('counts only the projected term when the depth gap is insignificant', () => {
    expect(separationAu(plx(10.0, 0.05), plx(10.0, 0.05), 5.0)).toBeCloseTo(500.0, 3);
    expect(separationAu(plx(10.0, 5.0), plx(9.0, 5.0), 1.0)).toBeCloseTo(100.0, 3);
  });

  it('counts the radial gap when significant (Pollux F)', () => {
    expect(separationAu(plx(96.5, 0.3), plx(3.36, 0.31), 57.3) / AU_PER_PC).toBeGreaterThan(280.0);
    expect(separationExceedsLimit(plx(96.5, 0.3), plx(3.36, 0.31), 57.3)).toBe(true);
  });

  it('keeps a 0.9 pc gap inside the limit, a missing σ read as zero', () => {
    expect(separationExceedsLimit(plx(94.3, null), plx(103.1, 0.02), 5.0)).toBe(false);
  });
});

describe('pairBeyondSeparationLimit', () => {
  const ANCHOR = plx(96.5, 0.3);
  const run = (rows: readonly GaiaAstrometryRow[], p: string | null, s: string | null, anchor: Parallax | null, rho: number) => {
    const pair = decomposed(wdsPair(), { primary: sourced(p), secondary: sourced(s) });
    return pairBeyondSeparationLimit(pair.primary, pair.secondary, anchor, rho, indices({ srcToAstrometry: astrometryMap(rows) }));
  };

  it('splits a companion from the anchor its partner inherits (Pollux F)', () => {
    expect(run([gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 0.31 })], null, '2', ANCHOR, 57.3)).toBe(true);
  });

  it('keeps an inner binary sharing one source, compared side to side and not to the anchor', () => {
    expect(run([gaiaRow('9', { parallaxMas: 4.36, parallaxErrorMas: 0.02 })], '9', '9', plx(7.32, 0.02), 0.0)).toBe(false);
  });

  it('keeps a concordant pair, a low-poe parallax, and a pair with no parallax', () => {
    expect(run([gaiaRow('2', { parallaxMas: 100.5, parallaxErrorMas: 0.05 })], null, '2', plx(100.0, 0.05), 5.0)).toBe(false);
    expect(run([gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 1.0 })], null, '2', ANCHOR, 57.3)).toBe(false);
    expect(run([], null, null, ANCHOR, 57.3)).toBe(false);
  });

  it('reads V/70A only where it is the star\'s smallest error, never in place of a distrusted Gaia fit (03305+2006 B)', () => {
    const split = (gliese: { mas: number; errMas: number }) => {
      const pair = decomposed(wdsPair(), { primary: sourced('1'), secondary: sourced('2') });
      return pairBeyondSeparationLimit(pair.primary, pair.secondary, null, 19.6, indices({
        srcToAstrometry: astrometryMap([gaiaRow('1', { parallaxMas: 26.79, parallaxErrorMas: 0.03 }), gaiaRow('2', { parallaxMas: 27.42, parallaxErrorMas: 0.53, ruwe: 31 })]),
        gliese: { byKey: new Map([['3232', glieseRow('3232', { parallax: { ...gliese, trigonometric: true } })]]), rowCount: 1 },
        manifestDesignations: { bySource: new Map([['2', { tyc: null, gl: 'GJ 3232' }]]) },
      }));
    };
    expect(split({ mas: 62.4, errMas: 10.3 })).toBe(false);
    expect(split({ mas: 62.4, errMas: 0.3 })).toBe(true);
  });

  it('judges a side positive on the parallax it is compared at, not the one its calibration reaches', () => {
    const bright = gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.05, gMag: 5.5 });
    const faint = gaiaRow('2', { parallaxMas: -0.01, parallaxErrorMas: 0.02, gMag: 13.0 });
    expect(calibrateGaiaRow(faint).parallaxMas).toBeGreaterThan(0.0);
    expect(run([bright, faint], '1', '2', null, 5.0)).toBe(false);
  });
});

describe('parallaxGapTestimony', () => {
  const side = (id: string, parallaxMas: number | null, over: Partial<GaiaAstrometryRow> = {}) =>
    gaiaRow(id, { parallaxMas, parallaxErrorMas: 0.03, ...over });
  const ask = (p: GaiaAstrometryRow, s: GaiaAstrometryRow, over: Case = {}) =>
    parallaxGapTestimony(evidence({ primaryGaia: '1', secondaryGaia: '2', rows: [p, s], ...over }));
  const gap = (sigma: number) => sigma * Math.hypot(0.03, 0.03);

  it('rejects from 10σ up', () => {
    expect(ask(side('1', 10.0), side('2', 10.0 - gap(DECISIVE_GAP_SIGMA + 0.01)))).toBe('optical');
    expect(ask(side('1', 10.0), side('2', 10.0 - gap(DECISIVE_GAP_SIGMA - 0.01)))).toBe('silent');
  });

  it('is silent for a gap worth under 1 pc, whatever its σ', () => {
    expect(ask(side('1', 100.0), side('2', 99.0))).toBe('silent');
  });

  it('reads only a side\'s own trusted parallax: no lent distance, no flagged fit, an NSS refit included', () => {
    expect(ask(side('1', null), side('2', 5.0), { systemParallax: plx(10.0, 0.03), lent: plx(10.0, 0.03) })).toBe('silent');
    expect(ask(side('1', 10.0, { ruwe: 3.0 }), side('2', 5.0))).toBe('silent');
    expect(ask(side('1', 10.0, { ruwe: 3.0 }), side('2', 5.0), { nss: ['1'] })).toBe('silent');
    expect(ask(side('1', 10.0), side('2', 5.0), { nss: ['1'] })).toBe('optical');
  });

  it('is silent for a parallax that is no distance', () => {
    expect(ask(side('1', 10.0), side('2', -0.5))).toBe('silent');
  });

  it('reads a flagged side\'s HIP2 parallax in its place', () => {
    expect(ask(side('1', 10.0, { ruwe: 3.0 }), side('2', 5.0), { primaryHip: 7, hip2: [[7, 9.8, 0.2]] })).toBe('optical');
  });
});

describe('separationTestimony', () => {
  it('rejects on a sound lent distance at 3σ, and never on an unsound one (05049+3054 AB)', () => {
    const ask = (lentBasis: 'sound' | 'unsound') => separationTestimony(evidence({
      primaryGaia: '1', rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.05 })], lent: plx(9.7, 0.05), lentBasis,
    }));
    expect([ask('sound'), ask('unsound')]).toEqual(['optical', 'silent']);
  });
});

describe('disturbedGapTestimony', () => {
  const parallaxOf = (id: string, parallaxMas: number, over: Partial<MeasuredAstrometry> = {}) => measured({
    parallaxMas, parallaxErrorMas: 0.03, parallaxFrom: sourceRowRef(GAIA_ASTROMETRY, id), ...over,
  });
  const ask = (secondMas: number, over: Partial<Case> = {}) => disturbedGapTestimony(evidence({
    primaryGaia: '1', secondaryGaia: '2',
    rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.03, ruwe: 3.0 }), gaiaRow('2', { parallaxMas: secondMas, parallaxErrorMas: 0.03 })],
    primaryAst: parallaxOf('1', 10.0), secondaryAst: parallaxOf('2', secondMas), ...over,
  }));
  const gap = (sigma: number) => sigma * Math.hypot(0.03, 0.03);

  it('rejects from 10σ up, a flagged fit let in', () => {
    expect(ask(10.0 - gap(DECISIVE_GAP_SIGMA + 0.01))).toBe('optical');
    expect(ask(10.0 - gap(DECISIVE_GAP_SIGMA - 0.01))).toBe('silent');
  });

  it('reads a parallax borrowed through a position match, on a side that binds no source', () => {
    expect(ask(5.0, { secondaryGaia: null, secondaryAst: parallaxOf('2', 5.0, { identifiedBy: 'position_match' }) })).toBe('optical');
  });

  it('holds a side with none to an unsound lent distance, and leaves a sound one to the separation limit unless the other side is disturbed', () => {
    const bare = { secondaryGaia: null, secondaryAst: UNRESOLVED_ASTROMETRY };
    const clean = { rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.03 })] };
    expect(ask(5.0, { ...bare, ...clean, lent: plx(5.0, 0.03), lentBasis: 'unsound' })).toBe('optical');
    expect(ask(5.0, { ...bare, ...clean, lent: plx(9.8, 0.03), lentBasis: 'unsound' })).toBe('silent');
    expect(ask(5.0, { ...bare, ...clean, lent: plx(5.0, 0.03) })).toBe('silent');
    expect(ask(5.0, { ...bare, lent: plx(5.0, 0.03) })).toBe('optical');
  });

  it('is silent where a side measures nothing and is lent nothing', () => {
    expect(ask(5.0, { secondaryAst: UNRESOLVED_ASTROMETRY })).toBe('silent');
  });
});
