import { describe, expect, it } from 'vitest';
import { AU_PER_PC } from '../../../src/astro-core/astronomy-constants';
import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { glieseRow } from '../../catalog/gliese-fixture';
import { wdsPair } from '../../wds/wds-fixture';
import type { WdsPair } from '../../wds/wds-pure';
import { measured } from '../astrometry/astrometry-fixture';
import { UNRESOLVED_ASTROMETRY, type ComponentAstrometry, type MeasuredAstrometry } from '../astrometry/routes-pure';
import type { Parallax } from '../astrometry/system-anchors-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { gaia5pRow } from '../load/load-fixture';
import { UNKNOWN_COMPONENT_MASS_MSUN } from '../masses/pair-masses';
import type { OrbitVia } from '../multiples-record-pure';
import { NO_ORBIT, type PairOrbit } from '../orbits/select-orbit-pure';
import { measuredA, type OrbitElements } from '../orbits/nss-elements-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import { nssRow } from '../orbits/nss-fixture';
import {
  anchorParallax, bothGaiaVerdict, CIRCULAR_KM_S_1AU_1MSUN, classifyPairOptical, cpmBaselineVerdict, escapeVelocityKmS, OPTICAL_REJECT_VIA,
  pairBeyondSeparationLimit, RADIAL_SEPARATION_SIGMA, separationAu, separationExceedsLimit, transverseVelocityKmS, type PairContext,
} from './optical-tiers-pure';
import { calibrateGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { orbitalPmBudgetKmS } from './pm-budget-pure';

const DEFAULT_TOTAL_MASS = 2 * UNKNOWN_COMPONENT_MASS_MSUN;
const plx = (parallaxMas: number, parallaxErrorMas: number | null): Parallax => ({ parallaxMas, parallaxErrorMas });
const gaiaRow = (sourceId: string, over: Partial<GaiaAstrometryRow>): GaiaAstrometryRow => gaia5pRow({ sourceId, ...over });
const fastMoving = (over: Partial<MeasuredAstrometry> = {}): MeasuredAstrometry => measured({ pmraMasyr: 4100, pmdecMasyr: -3200, ...over });

interface Case {
  notes?: string;
  primaryGaia?: string | null;
  secondaryGaia?: string | null;
  primaryHip?: number | null;
  secondaryHip?: number | null;
  rows?: readonly GaiaAstrometryRow[];
  hip2?: readonly (readonly [hip: number, plxMas: number, plxErrorMas?: number])[];
  magPri?: number | null;
  magSec?: number | null;
  orbitVia?: OrbitVia;
  rhoLast?: number | null;
  pair?: WdsPair;
  systemParallax?: Parallax | null;
  totalMassMsun?: number;
  budget?: number;
  primaryAst?: ComponentAstrometry;
  secondaryAst?: ComponentAstrometry;
  systemPm?: PairContext['systemPm'];
  curatedRejection?: boolean;
  nss?: readonly string[];
}

function classify(c: Case = {}) {
  const pair = c.pair ?? wdsPair({ notes: c.notes ?? '    ', magPri: c.magPri ?? null, magSec: c.magSec ?? null, rhoLast: c.rhoLast === undefined ? 5.0 : c.rhoLast });
  const side = (gaia: string | null | undefined, hip: number | null | undefined) => ({
    ...sourced(gaia ?? null), hip: hip ?? null,
  });
  const p = decomposed(pair, { primary: side(c.primaryGaia, c.primaryHip), secondary: side(c.secondaryGaia, c.secondaryHip) });
  const ix = indices({
    srcToAstrometry: astrometryMap(c.rows ?? []),
    hip2: new Map((c.hip2 ?? []).map(([hip, plxMas, plxErrorMas]) => [hip, hip2AstrometryRow({ plxMas, plxErrorMas: plxErrorMas ?? null })])),
    srcToNss: new Map((c.nss ?? []).map((id) => [id, nssRow({ sourceId: id })])),
  });
  return classifyPairOptical(p, {
    orbitVia: c.orbitVia ?? 'none',
    astrometry: { primary: c.primaryAst ?? UNRESOLVED_ASTROMETRY, secondary: c.secondaryAst ?? UNRESOLVED_ASTROMETRY },
    systemParallax: c.systemParallax ?? null,
    systemPm: c.systemPm ?? null,
    totalMassMsun: c.totalMassMsun ?? DEFAULT_TOTAL_MASS,
    orbitalPmBudgetKmS: c.budget ?? 0,
    curatedRejection: c.curatedRejection ?? false,
  }, ix);
}

describe('classifyPairOptical: curated rejection', () => {
  it('rejects a listed pair before any other tier, a WDS physical flag and an orbit included', () => {
    expect(classify({ curatedRejection: true, notes: 'V   ', orbitVia: 'orb6' })).toBe('curated_rejected');
  });
});

describe('classifyPairOptical: WDS notes', () => {
  it('keeps on T / V / Z, rejects on S / U / X / Y, and a reject char wins', () => {
    expect(classify({ notes: 'V   ' })).toBe('wds_notes_kept');
    expect(classify({ notes: 'U   ' })).toBe('wds_notes_rejected');
    expect(classify({ notes: 'VU  ' })).toBe('wds_notes_rejected');
  });
});

describe('classifyPairOptical: both Gaia', () => {
  const both = (p: Partial<GaiaAstrometryRow>, s: Partial<GaiaAstrometryRow>, rest: Case = {}) =>
    classify({ primaryGaia: '1', secondaryGaia: '2', rows: [gaiaRow('1', p), gaiaRow('2', s)], ...rest });

  it('keeps concordant parallax and proper motion', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: 10.0, pmdecMasyr: -5.0 },
      { parallaxMas: 10.01, parallaxErrorMas: 0.05, pmraMasyr: 10.1, pmdecMasyr: -4.9 })).toBe('gaia_kept');
  });

  it('sends a within-limit 3σ parallax disagreement to the escape gate, which keeps a matching PM', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.001 }, { parallaxMas: 10.05, parallaxErrorMas: 0.001 })).toBe('gaia_kept');
  });

  it('rejects a beyond-limit disagreement (reachable only below tier 3\'s poe floor)', () => {
    const calibrated = (id: string, parallaxMas: number) => calibrateGaiaRow(gaiaRow(id, { parallaxMas, parallaxErrorMas: 0.001 }));
    expect(bothGaiaVerdict(calibrated('1', 10.0), calibrated('2', 5.0), null, 6.0, 0))
      .toBe('rejected');
  });

  it('rejects a transverse velocity far past escape, keeps an orbital PM split inside it', () => {
    const at = (pmra: number) => both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: 0, pmdecMasyr: 0 }, { parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: pmra, pmdecMasyr: 0 });
    expect(at(200.0)).toBe('gaia_rejected');
    expect(at(10.0)).toBe('gaia_kept');
  });

  it('raises the reject threshold by the orbital-PM budget (22039-2451 AC)', () => {
    const ac = (budget: number) => both({ parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 0, pmdecMasyr: 0 },
      { parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 30.0, pmdecMasyr: 0 }, { budget });
    expect(ac(0)).toBe('gaia_rejected');
    expect(ac(5.0)).toBe('gaia_kept');
  });

  it('withholds the budget from a pair not positively collocated (AR Cas AF / AG)', () => {
    expect(both({ parallaxMas: 4.9, parallaxErrorMas: 0.03, pmraMasyr: 0, pmdecMasyr: 0 },
      { parallaxMas: 4.9, parallaxErrorMas: 0.03, pmraMasyr: 3.6, pmdecMasyr: 0 }, { rhoLast: 67.0, totalMassMsun: 9.9, budget: 10.0 }))
      .toBe('gaia_rejected');
  });

  it('keeps on a both-Gaia agreement whatever the fits\' flags, and never rejects on a flagged one', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, ruwe: 3.0 }, { parallaxMas: 10.01, parallaxErrorMas: 0.05 })).toBe('gaia_kept');
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.5, ruwe: 3.0 }, { parallaxMas: 5.0, parallaxErrorMas: 0.001 }, { magPri: 4.0, magSec: 6.0 }))
      .toBe('mag_heuristic_kept');
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.5 }, { parallaxMas: 5.0, parallaxErrorMas: 0.001 }, { magPri: 4.0, magSec: 6.0 }))
      .toBe('sep_limit_rejected');
  });

  it('compares two Gaia rows on their common calibration footing: γ¹ For AB, A too bright for the zero-point B takes', () => {
    const gamma1For = { primaryGaia: '1', secondaryGaia: '2', rhoLast: 12.1, magPri: 6.14, magSec: 12.7 };
    const a = { parallaxMas: 8.9169, parallaxErrorMas: 0.0285, pmraMasyr: -51.2188, pmdecMasyr: -128.2369, ruwe: 1.1085, gMag: 5.859436, eclLatDeg: -38.73 };
    const b = { parallaxMas: 9.002, parallaxErrorMas: 0.017, pmraMasyr: -48.8819, pmdecMasyr: -128.6144, ruwe: 1.3567, gMag: 11.809315, eclLatDeg: -38.73 };
    expect(classify({ ...gamma1For, rows: [gaiaRow('1', a), gaiaRow('2', b)] })).toBe('gaia_kept');
    const bAlone = calibrateGaiaRow(gaiaRow('2', b));
    expect(Math.abs(bAlone.parallaxMas! - a.parallaxMas) / Math.hypot(a.parallaxErrorMas, bAlone.parallaxErrorMas!)).toBeGreaterThan(RADIAL_SEPARATION_SIGMA);
  });

  it('lets an orbit on file override a both-Gaia disagreement', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.001 }, { parallaxMas: 10.05, parallaxErrorMas: 0.001 }, { orbitVia: 'orb6' })).toBe('orbit_kept');
  });
});

describe('classifyPairOptical: separation limit', () => {
  const pollux = gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 0.31 });

  it('rejects a well-measured companion far from the system anchor (Pollux F)', () => {
    expect(classify({ secondaryGaia: '2', rows: [pollux], rhoLast: 57.3, systemParallax: plx(96.5, 0.3) })).toBe('sep_limit_rejected');
  });

  it('is silent for a concordant companion, without an anchor, and below the poe floor', () => {
    const mags = { magPri: 4.0, magSec: 6.0 };
    expect(classify({ secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 100.5, parallaxErrorMas: 0.05 })], systemParallax: plx(100.0, 0.05), ...mags }))
      .toBe('mag_heuristic_kept');
    expect(classify({ secondaryGaia: '2', rows: [pollux], ...mags })).toBe('mag_heuristic_kept');
    expect(classify({ secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 1.0 })], systemParallax: plx(100.0, 0.05), ...mags }))
      .toBe('mag_heuristic_kept');
  });

  it('anchors on a distrusted fit\'s HIP2 row, else on nothing, and on a trusted fit as measured', () => {
    const ix = (ruwe: number, hip2: boolean) => indices({
      srcToAstrometry: astrometryMap([gaiaRow('1', { parallaxMas: 9.949, parallaxErrorMas: 0.215, ruwe })]),
      hip2: new Map(hip2 ? [[85112, hip2AstrometryRow({ plxMas: 8.29, plxErrorMas: 0.33 })]] : []),
    });
    const a = measured({ parallaxMas: 9.949, parallaxErrorMas: 0.215 });
    const c = decomposed(wdsPair({}), { primary: { ...sourced('1'), hip: 85112 } }).primary;
    expect(anchorParallax(a, c, ix(1.909, true))).toEqual(plx(8.29, 0.33));
    expect(anchorParallax(a, c, ix(1.909, false))).toBeNull();
    expect(anchorParallax(a, c, ix(1.0, true))).toEqual(plx(9.949, 0.215));
  });

  it('never lets the system anchor stand in for a side measured only by a distrusted fit', () => {
    const rows = [pollux, gaiaRow('1', { parallaxMas: 96.5, parallaxErrorMas: 0.3, ruwe: 2.5 })];
    expect(classify({ primaryGaia: '1', secondaryGaia: '2', rows, rhoLast: 57.3, systemParallax: plx(96.5, 0.3), magPri: 4.0, magSec: 6.0 }))
      .toBe('mag_heuristic_kept');
  });

  it('yields to an orbit on file', () => {
    expect(classify({ secondaryGaia: '2', rows: [pollux], orbitVia: 'orb6', rhoLast: 57.3, systemParallax: plx(96.5, 0.3) })).toBe('orbit_kept');
  });
});

describe('classifyPairOptical: orbit and magnitude gap', () => {
  it('keeps a magnitude gap of 5 or less, rejects a wider one, keeps a pair with no magnitudes', () => {
    expect(classify({ magPri: 4.0, magSec: 6.0 })).toBe('mag_heuristic_kept');
    expect(classify({ magPri: 2.0, magSec: 10.0 })).toBe('mag_heuristic_rejected');
    expect(classify()).toBe('mag_heuristic_kept');
  });

  it('lets an orbit on file override the gap (Sirius A-B) and the absence of data', () => {
    expect(classify({ magPri: -1.47, magSec: 8.44, orbitVia: 'orb6' })).toBe('orbit_kept');
    expect(classify({ orbitVia: 'gaia_nss' })).toBe('orbit_kept');
  });
});

describe('classifyPairOptical: asymmetric Gaia + HIP2', () => {
  it('rejects a kpc split off a poorly measured Gaia parallax (Sirius A-C)', () => {
    expect(classify({ primaryHip: 32349, secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 0.5, parallaxErrorMas: 0.15 })], hip2: [[32349, 378.0]] }))
      .toBe('asymm_rejected');
  });

  it('keeps a concordant pair, whichever side is saturated', () => {
    const row = (id: string) => gaiaRow(id, { parallaxMas: 10.0, parallaxErrorMas: 0.1 });
    expect(classify({ primaryHip: 1, secondaryGaia: '2', rows: [row('2')], hip2: [[1, 10.01]] })).toBe('asymm_kept');
    expect(classify({ primaryGaia: '1', secondaryHip: 2, rows: [row('1')], hip2: [[2, 10.01]] })).toBe('asymm_kept');
  });

  it('never rejects on a distrusted Gaia fit: HIP2 stands in, an NSS refit stays trusted (ρ Her AB)', () => {
    const rhoHer = (ruwe: number, nss: readonly string[] = []) => classify({
      primaryGaia: '1', primaryHip: 85112, secondaryGaia: '2', rhoLast: 4.5, hip2: [[85112, 8.29, 0.33]], nss,
      rows: [gaiaRow('1', { parallaxMas: 9.949, parallaxErrorMas: 0.215, ruwe }), gaiaRow('2', { parallaxMas: 8.911, parallaxErrorMas: 0.078 })],
    });
    expect(rhoHer(1.0)).toBe('sep_limit_rejected');
    expect(rhoHer(1.909)).toBe('asymm_kept');
    expect(rhoHer(1.909, ['1'])).toBe('sep_limit_rejected');
  });

  it('keeps a 3σ HIP2-vs-Gaia offset worth under 1 pc (AU Mic)', () => {
    expect(classify({ primaryHip: 5, secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 103.1, parallaxErrorMas: 0.02 })], hip2: [[5, 94.3]] }))
      .toBe('asymm_kept');
  });
});

describe('separation geometry', () => {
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

describe('cpmBaselineVerdict (61 Cyg: 5.2″/yr over a century)', () => {
  const cpm = (over: Partial<WdsPair> = {}) => wdsPair({
    dateFirst: 1900, thetaFirst: 90.0, rhoFirst: 5.0, dateLast: 2000, thetaLast: 90.0, rhoLast: 5.0, magPri: 4.0, magSec: 6.0, ...over,
  });
  const PM = [4100.0, -3200.0] as const;

  it('keeps static geometry, rejects drift tracking the slip, by ρ or by PA alone', () => {
    expect(cpmBaselineVerdict(cpm(), ...PM)).toBe('kept');
    expect(cpmBaselineVerdict(cpm({ rhoLast: 300.0 }), ...PM)).toBe('rejected');
    expect(cpmBaselineVerdict(cpm({ rhoFirst: 200.0, rhoLast: 200.0, thetaLast: 180.0 }), ...PM)).toBe('rejected');
  });

  it('is silent between the floor and half the slip, for a slow primary, missing data, and a zero baseline', () => {
    expect(cpmBaselineVerdict(cpm({ rhoLast: 105.0 }), ...PM)).toBeNull();
    expect(cpmBaselineVerdict(cpm({ rhoLast: 300.0 }), 50.0, 0.0)).toBeNull();
    expect(cpmBaselineVerdict(cpm({ rhoFirst: null }), ...PM)).toBeNull();
    expect(cpmBaselineVerdict(cpm(), null, -3200.0)).toBeNull();
    expect(cpmBaselineVerdict(cpm({ dateFirst: 2000, dateLast: 2000, rhoLast: 300.0 }), ...PM)).toBeNull();
  });

  describe('as the cascade\'s tier', () => {
    const pair = (over: Partial<WdsPair> = {}) => cpm({ rhoLast: 300.0, ...over });
    const inherited = (via: 'unresolved' | 'athyg_position' | 'gaia_5p'): ComponentAstrometry =>
      via === 'unresolved' ? UNRESOLVED_ASTROMETRY : fastMoving({ astrometryVia: via, parallaxMas: null, parallaxErrorMas: null, pmraMasyr: null, pmdecMasyr: null });

    it('engages for a secondary with no parallax of its own', () => {
      expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('unresolved') })).toBe('cpm_baseline_rejected');
      expect(classify({ pair: pair({ rhoLast: 5.0 }), primaryAst: fastMoving(), secondaryAst: inherited('unresolved') })).toBe('cpm_baseline_kept');
      expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('athyg_position') })).toBe('cpm_baseline_rejected');
      expect(classify({ pair: pair({ rhoLast: 5.0, magPri: 5.5, magSec: 11.0 }), primaryAst: fastMoving(), secondaryAst: inherited('gaia_5p') }), 'its primary\'s route, no identifier of its own (ι Crt B)')
        .toBe('cpm_baseline_kept');
    });

    it('is silent for a secondary with its own route, and with no primary PM', () => {
      expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('gaia_5p'), secondaryGaia: '2' })).toBe('mag_heuristic_kept');
      expect(classify({ pair: pair(), secondaryAst: inherited('unresolved') })).toBe('mag_heuristic_kept');
    });

    it('lets a PM-less primary borrow the system PM anchor', () => {
      expect(classify({ pair: pair(), secondaryAst: inherited('unresolved'), systemPm: { pmraMasyr: 4100.0, pmdecMasyr: -3200.0 } }))
        .toBe('cpm_baseline_rejected');
    });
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

describe('escape and transverse velocity', () => {
  it('escapes 1 M☉ at 1 AU at ~42.1 km/s, and is null at zero separation', () => {
    expect(escapeVelocityKmS(1.0, 1.0)).toBeCloseTo(42.12, 1);
    expect(escapeVelocityKmS(1.0, 0.0)).toBeNull();
  });

  it('moves 100 mas/yr at 5.95 pc at ~2.82 km/s', () => {
    expect(transverseVelocityKmS(100.0, 5.95)).toBeCloseTo(2.82, 2);
  });
});

describe('orbitalPmBudgetKmS', () => {
  const W = '22039-2451';
  const ac = decomposed(wdsPair({ wdsId: W, components: 'AC', rhoLast: 28.0 }));
  const ab = decomposed(wdsPair({ wdsId: W, components: 'AB', rhoLast: 3.4 }));
  const aaAb = decomposed(wdsPair({ wdsId: W, components: 'Aa,Ab', rhoLast: 0.0 }));
  const spectroscopic: OrbitElements = {
    pDays: 6.066, tJd: null, e: null, a: measuredA(0.08), iRad: null, periastronRad: null, nodeRad: null, q: null,
  };
  const orbits = new Map<DecomposedPair, PairOrbit>([[ac, NO_ORBIT], [ab, NO_ORBIT], [aaAb, { orbitVia: 'msc', elements: spectroscopic }]]);
  const masses = new Map([[ac, 1.2], [ab, 1.6], [aaAb, 1.5]]);
  const ANCHOR_PLX = 21.2;

  it('sums the tighter sub-pairs the components host, a sub-pair Gaia averages out contributing nothing', () => {
    const expected = CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt(1.6 / (3.4 * (1000.0 / ANCHOR_PLX)));
    expect(orbitalPmBudgetKmS(ac, [ac, ab, aaAb], (q) => orbits.get(q)!, masses, ANCHOR_PLX)).toBeCloseTo(expected, 6);
  });

  it('gives a pair with no measured ρ no budget', () => {
    expect(orbitalPmBudgetKmS(aaAb, [ac, ab, aaAb], (q) => orbits.get(q)!, masses, ANCHOR_PLX)).toBe(0.0);
  });

  it('ignores unrelated and wider pairs', () => {
    const acW = decomposed(wdsPair({ wdsId: 'W-1', components: 'AC', rhoLast: 28.0 }));
    const bd = decomposed(wdsPair({ wdsId: 'W-1', components: 'BD', rhoLast: 3.0 }));
    const de = decomposed(wdsPair({ wdsId: 'W-1', components: 'DE', rhoLast: 90.0 }));
    const none = new Map<DecomposedPair, PairOrbit>([acW, bd, de].map((p) => [p, NO_ORBIT]));
    const m = new Map([acW, bd, de].map((p) => [p, DEFAULT_TOTAL_MASS]));
    expect(orbitalPmBudgetKmS(acW, [acW, bd, de], (q) => none.get(q)!, m, ANCHOR_PLX)).toBe(0.0);
  });
});

describe('OPTICAL_REJECT_VIA', () => {
  it('is every rejecting tag, in cascade order', () => {
    expect(OPTICAL_REJECT_VIA).toEqual([
      'curated_rejected', 'wds_notes_rejected', 'sep_limit_rejected', 'gaia_rejected', 'asymm_rejected', 'cpm_baseline_rejected', 'mag_heuristic_rejected',
    ]);
  });
});
