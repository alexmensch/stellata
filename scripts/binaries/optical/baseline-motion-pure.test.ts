import { describe, expect, it } from 'vitest';
import type { WdsPair } from '../../wds/wds-pure';
import { wdsPair } from '../../wds/wds-fixture';
import { measured } from '../astrometry/astrometry-fixture';
import {
  baselineDrift, CPM_SLIP_MIN_ARCSEC, MOTION_BASELINE_MIN_YR, MOTION_PM_MIN_MASYR, motionTestimony, movedApart,
  orbitalAllowance, THETA_DIFFERENCE_ERROR_RAD, weighDrift, type BaselineDrift,
} from './baseline-motion-pure';
import { inheritedFrom } from '../multiples-record-pure';
import { evidence, gaiaRow, sixtyOneCyg, type Case } from './evidence-fixture';

const PM = { pmraMasyr: 4100.0, pmdecMasyr: -3200.0 };
const EQUATOR = { raDeg: 0.0, decDeg: 0.0 };

describe('baselineDrift', () => {
  it('reads no drift and the whole slip as residual where the pair held still', () => {
    const drift = baselineDrift(sixtyOneCyg({ precise: EQUATOR }), PM)!;
    expect(drift.baselineYr).toBe(100);
    expect(drift.driftArcsec).toBeLessThan(0.01);
    expect(drift.slipArcsec).toBeCloseTo(520.1, 1);
    expect(drift.residualArcsec).toBeCloseTo(520.1, 1);
  });

  it('leaves no residual where the companion stayed on the sky', () => {
    const slip = Math.hypot(410, 320);
    const away = (Math.atan2(-410, 320) * 180) / Math.PI + 360;
    const drift = baselineDrift(sixtyOneCyg({ precise: EQUATOR, rhoFirst: 0.0, thetaFirst: 0.0, rhoLast: slip, thetaLast: away }), PM)!;
    expect(drift.residualArcsec).toBeLessThan(0.01);
    expect(drift.driftArcsec).toBeCloseTo(slip, 6);
  });

  it('turns both position angles to one north: a still pair at dec 85 reads 17 degrees apart in its own dates\' norths', () => {
    const near = { raDeg: 90.0, decDeg: 85.0 };
    const drift = baselineDrift(wdsPair({
      precise: near, dateFirst: 1830, dateLast: 2000, rhoFirst: 10.0, rhoLast: 10.0, thetaFirst: 90.0 - 10.8, thetaLast: 90.0,
    }), PM)!;
    expect(drift.driftArcsec).toBeLessThan(0.1);
  });

  it('reads the WDS id\'s place where the row prints no precise one, and is null without a measure, a motion or a baseline', () => {
    expect(baselineDrift(sixtyOneCyg({ wdsId: '21069+3845', precise: null }), PM)).not.toBeNull();
    expect(baselineDrift(sixtyOneCyg({ rhoFirst: null }), PM)).toBeNull();
    expect(baselineDrift(sixtyOneCyg(), null)).toBeNull();
    expect(baselineDrift(sixtyOneCyg({ dateFirst: 2000, dateLast: 2000 }), PM)).toBeNull();
  });
});

describe('weighDrift', () => {
  const at = (driftArcsec: number, residualArcsec: number, limitArcsec = 1.0): BaselineDrift => (
    { baselineYr: 100, slipArcsec: 10, driftArcsec, residualArcsec, limitArcsec }
  );
  const known = { kind: 'known', arcsec: 1.0 } as const;
  const unknown = { kind: 'unknown' } as const;

  it('keeps a drift inside the errors and the orbit, against a residual outside both', () => {
    expect(weighDrift(at(1.9, 10), known)).toBe('physical');
    expect(weighDrift(at(2.1, 10), known)).toBe('silent');
    expect(weighDrift(at(0.9, 1.9), known)).toBe('silent');
  });

  it('rejects a drift past the errors and the orbit, against a residual inside the errors alone', () => {
    expect(weighDrift(at(10, 0.9), known)).toBe('optical');
    expect(weighDrift(at(10, 1.1), known)).toBe('silent');
    expect(weighDrift(at(1.9, 0.9), known)).toBe('silent');
  });

  it('is silent where neither side fits twice as well as the other', () => {
    expect(weighDrift(at(1.9, 3.7), known)).toBe('silent');
    expect(weighDrift(at(2.1, 1.1, 1.2), { kind: 'known', arcsec: 0.8 })).toBe('silent');
  });

  it('asks a pair to all but stand still where its orbit could hide a fixed star\'s drift (θ Cyg AB, Sirius AD)', () => {
    const wide = { kind: 'known', arcsec: 50.0 } as const;
    expect(weighDrift(at(3.0, 30.0), wide)).toBe('physical');
    expect(weighDrift(at(3.1, 30.0), wide)).toBe('silent');
    expect(weighDrift(at(0.05, 0.9), wide)).toBe('silent');
  });

  it('never rejects on an unknown allowance, and keeps on one only within the errors', () => {
    expect(weighDrift(at(10, 0.5), unknown)).toBe('silent');
    expect(weighDrift(at(0.9, 10), unknown)).toBe('physical');
    expect(weighDrift(at(1.1, 10), unknown)).toBe('silent');
  });
});

describe('orbitalAllowance', () => {
  const pair = wdsPair({ rhoLast: 10.0 });
  const plx = { parallaxMas: 10.0, parallaxErrorMas: 0.1 };

  it('is 2.5 escape velocities over the baseline, at the pair\'s distance', () => {
    const allowance = orbitalAllowance(evidence({ pair, systemParallax: plx, totalMassMsun: 2.0 }), 100);
    expect(allowance.kind === 'known' && allowance.arcsec).toBeCloseTo(0.993, 2);
  });

  it('is unknown without a distance and without a separation', () => {
    expect(orbitalAllowance(evidence({ pair }), 100)).toEqual({ kind: 'unknown' });
    expect(orbitalAllowance(evidence({ pair: wdsPair({ rhoLast: 0.0 }), systemParallax: plx }), 100)).toEqual({ kind: 'unknown' });
  });
});

it('widens the measures\' limit with the wider separation', () => {
  const limitOf = (rhoFirst: number, rhoLast: number) => baselineDrift(sixtyOneCyg({ rhoFirst, rhoLast }), PM)!.limitArcsec;
  expect(limitOf(0.0, 0.0)).toBeCloseTo(0.9, 6);
  expect(limitOf(100.0, 5.0)).toBeCloseTo(3 * Math.hypot(0.3, 100 * THETA_DIFFERENCE_ERROR_RAD), 6);
});

describe('motionTestimony', () => {
  const still = (over: Partial<WdsPair> = {}) => sixtyOneCyg({ precise: EQUATOR, ...over });
  const moving = (pmraMasyr: number) => measured({ pmraMasyr, pmdecMasyr: 0.0 });
  const ask = (c: Case) => motionTestimony(evidence({ primaryAst: moving(200.0), systemParallax: { parallaxMas: 10.0, parallaxErrorMas: 0.1 }, ...c }));

  it('keeps a pair that held still, and rejects one whose companion stayed on the sky', () => {
    expect(ask({ pair: still() })).toBe('physical');
    expect(ask({ pair: still({ rhoFirst: 30.0, thetaFirst: 90.0, rhoLast: 10.0, thetaLast: 90.0 }) })).toBe('optical');
  });

  it('is silent on a WDS dubious double Gaia sees no companion of', () => {
    expect(ask({ pair: still({ notes: ' X  ' }) })).toBe('silent');
    expect(ask({ pair: still({ notes: ' X  ' }), primaryGaia: '1', secondaryGaia: '2' })).toBe('physical');
    expect(ask({ pair: still({ notes: ' X  ' }), primaryGaia: '1', secondaryGaia: '1' })).toBe('silent');
    const thirdStars = { primaryGaia: '1', secondaryGaia: '3', secondaryGaiaOrigin: inheritedFrom('C', 'blend') };
    expect(ask({ pair: still({ notes: ' X  ' }), ...thirdStars }), 'a source copied from a third star shows none (14182-2731 AD)').toBe('silent');
    const slipped = still({ notes: ' X  ', rhoFirst: 30.0, thetaFirst: 90.0, rhoLast: 10.0, thetaLast: 90.0 });
    expect(ask({ pair: slipped }), 'a rejection stands').toBe('optical');
  });

  it('asks from the baseline and the proper motion up', () => {
    expect(ask({ pair: still({ dateFirst: 2000 - MOTION_BASELINE_MIN_YR }) })).toBe('physical');
    expect(ask({ pair: still({ dateFirst: 2000 - MOTION_BASELINE_MIN_YR + 1 }) })).toBe('silent');
    const century = still({ dateFirst: 1800 });
    expect(ask({ pair: century, systemParallax: null, primaryAst: moving(MOTION_PM_MIN_MASYR) })).toBe('physical');
    expect(ask({ pair: century, systemParallax: null, primaryAst: moving(MOTION_PM_MIN_MASYR - 0.1) })).toBe('silent');
  });

  it('rejects on the system\'s motion where the primary has none, never keeps on it, and is silent without either (20242+1113 BC)', () => {
    const none = measured({ pmraMasyr: null, pmdecMasyr: null });
    const systemPm = { pmraMasyr: 200.0, pmdecMasyr: 0.0 };
    const slipped = still({ rhoFirst: 30.0, thetaFirst: 90.0, rhoLast: 10.0, thetaLast: 90.0 });
    expect(ask({ pair: slipped, primaryAst: none, systemPm })).toBe('optical');
    expect(ask({ pair: still(), primaryAst: none, systemPm })).toBe('silent');
    expect(ask({ pair: slipped, primaryAst: none })).toBe('silent');
  });

  describe('against both sides\' own Gaia motions', () => {
    const gaia = (secondaryPmra: number, over: { ruwe?: number } = {}): Case => ({
      primaryGaia: '1', secondaryGaia: '2',
      rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.1, pmraMasyr: 200.0, pmdecMasyr: 0.0 }),
        gaiaRow('2', { parallaxMas: 10.0, parallaxErrorMas: 0.1, pmraMasyr: secondaryPmra, pmdecMasyr: 0.0, ...over })],
    });
    const slipped = still({ rhoFirst: 30.0, thetaFirst: 90.0, rhoLast: 10.0, thetaLast: 90.0 });

    it('keeps only where they differ by under a fifth of the primary\'s, and rejects only where they differ by a fifth or more', () => {
      expect(ask({ pair: still(), ...gaia(161.0) })).toBe('physical');
      expect(ask({ pair: still(), ...gaia(160.0) })).toBe('silent');
      expect(ask({ pair: slipped, ...gaia(160.0) })).toBe('optical');
      expect(ask({ pair: slipped, ...gaia(161.0) })).toBe('silent');
    });

    it('checks against WDS\'s printed motion where Gaia has no trusted pair of them (36 Oph E, γ And BC)', () => {
      const printed = (pmraMasyr: number) => ({ pmraMasyr, pmdecMasyr: 0.0 });
      expect(ask({ pair: still({ secondaryPm: printed(101.0) }) })).toBe('physical');
      expect(ask({ pair: still({ secondaryPm: printed(100.0) }) })).toBe('silent');
      expect(ask({ pair: { ...slipped, secondaryPm: printed(100.0) } })).toBe('optical');
      expect(ask({ pair: { ...slipped, secondaryPm: printed(101.0) } })).toBe('silent');
      expect(ask({ pair: still({ secondaryPm: printed(0.1) }), ...gaia(200.0) }), 'two Gaia motions outrank it').toBe('physical');
    });

    it('checks a trusted secondary against the primary\'s motion where the primary\'s own fit is flagged (01243+5858 BC)', () => {
      const flaggedPrimary = (secondaryPmra: number): Case => ({
        primaryGaia: '1', secondaryGaia: '2',
        rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.1, pmraMasyr: 200.0, pmdecMasyr: 0.0, ruwe: 3.0 }),
          gaiaRow('2', { parallaxMas: 10.0, parallaxErrorMas: 0.1, pmraMasyr: secondaryPmra, pmdecMasyr: 0.0 })],
      });
      expect(ask({ pair: still(), ...flaggedPrimary(101.0) })).toBe('physical');
      expect(ask({ pair: still(), ...flaggedPrimary(100.0) })).toBe('silent');
    });

    describe('two fits, one flagged, that disagree in distance and motion (19270+7322 AC)', () => {
      const flaggedPair = (secondaryPlx: number, secondaryPmra: number, errorMas = 0.01): Case => ({
        primaryGaia: '1', secondaryGaia: '2',
        rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: errorMas, pmraMasyr: 200.0, pmdecMasyr: 0.0, ruwe: 3.0 }),
          gaiaRow('2', { parallaxMas: secondaryPlx, parallaxErrorMas: errorMas, pmraMasyr: secondaryPmra, pmdecMasyr: 0.0 })],
      });

      it('is not kept from a fifth of the parallax and a fifth of the motion up, never on one alone', () => {
        expect(ask({ pair: still(), ...flaggedPair(7.9, 159.0) })).toBe('silent');
        expect(ask({ pair: still(), ...flaggedPair(8.1, 159.0) })).toBe('physical');
        expect(ask({ pair: still(), ...flaggedPair(7.9, 161.0) })).toBe('physical');
      });

      it('is kept where the gap is under 10σ, however wide', () => {
        const errorAt = (sigma: number) => 5.0 / (sigma * Math.SQRT2);
        expect(ask({ pair: still(), ...flaggedPair(5.0, 159.0, errorAt(10.1)) })).toBe('silent');
        expect(ask({ pair: still(), ...flaggedPair(5.0, 159.0, errorAt(9.9)) })).toBe('physical');
      });

      it('is kept where the gap is worth under 1 pc, whatever its σ', () => {
        const near = (secondaryPlx: number): Case => ({
          primaryGaia: '1', secondaryGaia: '2',
          rows: [gaiaRow('1', { parallaxMas: 500.0, parallaxErrorMas: 0.1, pmraMasyr: 200.0, pmdecMasyr: 0.0, ruwe: 3.0 }),
            gaiaRow('2', { parallaxMas: secondaryPlx, parallaxErrorMas: 0.1, pmraMasyr: 159.0, pmdecMasyr: 0.0 })],
        });
        expect(ask({ pair: still(), ...near(390.0) })).toBe('physical');
        expect(ask({ pair: still(), ...near(320.0) })).toBe('silent');
      });

      it('leaves a rejection standing', () => {
        expect(ask({ pair: slipped, ...flaggedPair(7.9, 100.0) })).toBe('optical');
      });
    });

    it('takes no check from a distrusted secondary fit', () => {
      expect(ask({ pair: still(), ...gaia(0.0, { ruwe: 3.0 }) })).toBe('physical');
    });
  });
});

describe('movedApart (61 Cyg: 5.2″/yr over a century)', () => {
  const judge = (over: Partial<WdsPair> = {}, pm: typeof PM | null = PM) => movedApart(baselineDrift(sixtyOneCyg({ precise: EQUATOR, ...over }), pm));

  it('keeps static geometry, rejects drift tracking the slip, by ρ or by PA alone', () => {
    expect(judge()).toBe('physical');
    expect(judge({ rhoLast: 300.0 })).toBe('optical');
    expect(judge({ rhoFirst: 200.0, rhoLast: 200.0, thetaLast: 180.0 })).toBe('optical');
  });

  it('is silent between the floor and half the slip, for a slow primary and without a drift', () => {
    expect(judge({ rhoLast: 105.0 })).toBe('silent');
    expect(judge({ rhoLast: 300.0 }, { pmraMasyr: CPM_SLIP_MIN_ARCSEC * 10 - 1, pmdecMasyr: 0.0 })).toBe('silent');
    expect(movedApart(null)).toBe('silent');
  });
});
