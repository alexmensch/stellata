import { describe, expect, it } from 'vitest';
import { sameEpoch } from '../../catalog/measured-position/measured-position-pure';
import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { HIP2 } from '../../catalog/sources/hip2-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { measuredA, type OrbitA } from '../orbits/nss-elements-pure';

import { AU_PER_PC, DEG_TO_RAD } from '../../../src/astro-core/astronomy-constants';
import { unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { UNRESOLVED_ASTROMETRY } from '../astrometry/routes-pure';
import { componentKey } from '../component-tokens-pure';
import type { OrbitViaOnFile } from '../multiples-record-pure';
import { wdsPair } from '../../wds/wds-fixture';
import { gaia5pRow } from '../load/load-fixture';
import { astrometryMap, decomposed, indices, xid } from '../resolve/resolve-fixture';
import {
  CIRCULAR_ORBIT_OMEGA_RAD, UNKNOWN_COMPANION_MASS_RATIO_Q, orbitFields, place, standaloneRow, wdsYearToJd,
  type PairMassReads,
} from './multiples-rows-pure';
import { measured } from '../astrometry/astrometry-fixture';
import type { ComponentPlacement, SystemPlacement } from '../placement/placement-pure';
import { posteriors } from '../placement/posterior-fixture';
import { elements, evidence } from './stage6-fixture';

const placed = (parallaxMas: number): ComponentPlacement => ({ parallax: { parallaxMas, parallaxErrorMas: 0.1 }, distPc: 1000 / parallaxMas, basis: 'sound', pm: null, direction: unitVectorFromRaDec(0, 0) });

describe('place', () => {
  it('draws a component that measured a parallax along its own direction, at its placement', () => {
    const { position, astrometryVia } = place(measured({ raDeg: 90, decDeg: 0, parallaxMas: 11, pmraMasyr: 0, pmdecMasyr: 0 }), placed(10));
    expect(astrometryVia).toBe('gaia_5p');
    for (const [v, want] of [[position!.distPc, 100], [position!.xPc, 0], [position!.yPc, 100], [position!.zPc, 0]]) expect(v).toBeCloseTo(want, 6);
  });

  it('draws one that measured none where its group\'s primary is', () => {
    for (const a of [UNRESOLVED_ASTROMETRY, measured({ parallaxMas: null })]) {
      const { position, astrometryVia } = place(a, placed(10));
      expect([astrometryVia, position!.xPc]).toEqual(['system_inherited', 100]);
    }
  });

  it('draws nothing without a placement', () => {
    expect(place(measured(), null)).toEqual({ position: null, astrometryVia: 'gaia_5p' });
  });

  it('puts a mixed-epoch pair at one scene epoch, so its separation is the true J2016 one', () => {
    const distPc = 100.0;
    const [pmraMasyr, pmdecMasyr] = [3600.0, 0.0];
    const [raP, decP] = [150.0, 10.0];
    const cosd = Math.cos(decP * DEG_TO_RAD);
    const dt = CATALOG_SCENE_EPOCH - 1991.25;
    const primary = measured({
      astrometryVia: 'hip2_long_baseline', raDeg: raP - (pmraMasyr * dt) / (3600.0 * 1000.0 * cosd), decDeg: decP,
      parallaxMas: 1000 / distPc, pmraMasyr, pmdecMasyr, epoch: sameEpoch(1991.25),
    });
    const secondary = measured({ raDeg: raP + 5.0 / (3600.0 * cosd), decDeg: decP, parallaxMas: 1000 / distPc, pmraMasyr, pmdecMasyr });
    const p = place(primary, placed(10)).position!;
    const s = place(secondary, placed(10)).position!;
    expect(Math.abs(Math.hypot(s.xPc - p.xPc, s.yPc - p.yPc, s.zPc - p.zPc) * AU_PER_PC - 500)).toBeLessThan(1);
    const stale = unitVectorFromRaDec(primary.raDeg, primary.decDeg);
    expect(Math.hypot(s.xPc - stale.x * distPc, s.yPc - stale.y * distPc, s.zPc - stale.z * distPc) * AU_PER_PC).toBeGreaterThan(8000);
  });
});

describe('wdsYearToJd', () => {
  it('reads a year as the Julian-year JD it starts on', () => {
    expect(wdsYearToJd(2000)).toBe(2451545.0);
    expect(wdsYearToJd(2020)).toBe(2458850.0);
    expect(wdsYearToJd(1980)).toBe(2444240.0);
    expect(wdsYearToJd(null)).toBeNull();
  });
});

describe('orbitFields — the estimated-element backstops', () => {
  const nss = (over: Parameters<typeof elements>[0] = {}) => ({ orbitVia: 'gaia_nss' as const, elements: elements(over) });

  it('derives a Kepler a at the default q', () => {
    const f = orbitFields(nss(), evidence('G2V', '')).fields;
    expect(f.q).toBe(UNKNOWN_COMPANION_MASS_RATIO_Q);
    expect(f.aAU).toBeCloseTo(1.5 ** (1 / 3), 9);
    expect(f.aVia).toBe('kepler_mass_estimate');
  });

  it('leaves a catalogue a and q alone', () => {
    const f = orbitFields(nss({ a: measuredA(23.0), q: 0.4 }), evidence('G2V', '')).fields;
    expect([f.aAU, f.aVia, f.q]).toEqual([23.0, 'catalog', 0.4]);
  });

  it('backfills a circular orbit\'s ω, never an eccentric one\'s', () => {
    expect(orbitFields(nss({ e: 0.0, periastronRad: null }), evidence('G2V', '')).fields.omegaRad).toBe(CIRCULAR_ORBIT_OMEGA_RAD);
    expect(orbitFields(nss({ e: 0.3, periastronRad: null }), evidence('G2V', '')).fields.omegaRad).toBeNull();
  });

  it('takes the default primary mass for an unparseable type', () => {
    expect(orbitFields(nss(), evidence('', '')).fields.aAU).toBeCloseTo(1.5 ** (1 / 3), 9);
  });

  it('backstops nothing without an orbit, or on a visual orbit', () => {
    expect(orbitFields({ orbitVia: 'none' }, evidence('G2V', '')).fields).toMatchObject({ q: null, aAU: null, aVia: 'none' });
    const visual = orbitFields({ orbitVia: 'orb6' satisfies OrbitViaOnFile, elements: elements({ e: 0.0, periastronRad: null }) }, evidence('G2V', '')).fields;
    expect([visual.q, visual.aAU, visual.omegaRad]).toEqual([null, null, null]);
  });

  it('estimates a visual orbit\'s a by Kepler where Stage 4 withheld it as overweight, and backstops nothing else (05025+4105 AB)', () => {
    const visual = (a: OrbitA | null) => ({ orbitVia: 'orb6' as const, elements: elements({ e: 0.0, periastronRad: null, q: 0.5, a }) });
    const withheld = orbitFields(visual({ kind: 'withheld_overweight', au: 567 }), evidence('G2V', '')).fields;
    expect([withheld.aVia, withheld.q, withheld.omegaRad]).toEqual(['kepler_mass_estimate', 0.5, null]);
    expect(withheld.aAU).toBeCloseTo(2 ** (1 / 3), 9);
    expect(orbitFields(visual(null), evidence('G2V', '')).fields.aAU).toBeNull();
  });

  it('sizes a by the masses q came from, ahead of the primary\'s type', () => {
    const f = orbitFields(nss(), evidence('G2V', '', { mscMasses: { priMsun: 6, secMsun: 2 } }));
    expect(f.fields.aAU).toBeCloseTo(2, 9);
    expect(f.masses).toEqual({ primary: null, secondary: null });
  });

  it('estimates no withheld a without a q to split the mass by', () => {
    const visual = { orbitVia: 'orb6' as const, elements: elements({ a: { kind: 'withheld_overweight', au: 567 } }) };
    expect(orbitFields(visual, evidence('', '')).fields).toMatchObject({ aAU: null, aVia: 'none' });
  });
});

describe('orbitFields — the masses read', () => {
  const nss = (over: Parameters<typeof elements>[0] = {}) => ({ orbitVia: 'gaia_nss' as const, elements: elements(over) });
  const reads = (m: PairMassReads) => [m.primary && [m.primary.mass.kind, m.primary.q, m.primary.a], m.secondary && [m.secondary.mass.kind, m.secondary.q, m.secondary.a]];

  it('reads both sides for q and the primary again for the Kepler a', () => {
    expect(reads(orbitFields(nss(), evidence('G2V', 'K1V')).masses)).toEqual([['main_sequence', 'fed', 'fed'], ['main_sequence', 'fed', null]]);
  });

  it('says q came from no mass when either side has none, so the default q stood in', () => {
    expect(reads(orbitFields(nss(), evidence('G2V', 'L4')).masses)).toEqual([['main_sequence', 'unfed', 'fed'], ['unparsed', 'unfed', null]]);
  });

  it('says the default primary mass stood in for a Kepler a when the primary has no type', () => {
    expect(reads(orbitFields(nss(), evidence('', 'K1V')).masses)).toEqual([['no_type', 'unfed', 'default'], ['main_sequence', 'unfed', null]]);
  });

  it('reads no mass where the orbit publishes q and a, or there is no orbit', () => {
    expect(reads(orbitFields(nss({ a: measuredA(23.0), q: 0.4 }), evidence('G2V', '')).masses)).toEqual([null, null]);
    expect(reads(orbitFields({ orbitVia: 'none' }, evidence('G2V', '')).masses)).toEqual([null, null]);
  });
});

describe('standaloneRow', () => {
  const nowhere: SystemPlacement = { components: new Map(), systems: new Map(), groups: [] };
  const unplacedCtx = { letters: new Map(), closestCompanion: new Map(), anchors: { choices: new Map(), offsets: new Map() }, placement: nowhere, bailerJones: posteriors() };

  it('carries its system\'s anchor letter and its offset from it', () => {
    const W = '99999+9999';
    const r = standaloneRow(xid(W, 'X', null), { ...unplacedCtx, indices: indices(), anchors: {
      choices: new Map([[W, { pair: decomposed(wdsPair({ wdsId: W, components: 'Aa,Ab' })), rankedOut: [] }]]),
      offsets: new Map([[componentKey(W, 'X'), { sepArcsec: 12.0, paDeg: 30.0 }]]),
    } });
    expect([r.anchorComp, r.anchorSepArcsec, r.anchorPaDeg]).toEqual(['Aa', 12.0, 30.0]);
  });

  it('runs Stage 3\'s cascade: a HIP with no Gaia source places off its HIP2 row, ahead of its system\'s distance', () => {
    const hip2 = new Map([[677, hip2AstrometryRow({ ref: sourceRowRef(HIP2, 677), plxMas: 33.62 })]]);
    const W = '00084+2905';
    const ctx = { ...unplacedCtx, indices: indices({ hip2 }), placement: { ...nowhere, systems: new Map([[W, placed(1000)]]) } };
    const r = standaloneRow(xid('00084+2905', 'A', null, 677), ctx);
    expect(r.astrometryVia).toBe('hip2_long_baseline');
    expect(r.distPc).toBeCloseTo(1000 / 33.62, 9);
    const bare = standaloneRow(xid('00084+2905', 'A', null, 678), ctx);
    expect([bare.astrometryVia, bare.distPc]).toEqual(['system_inherited', 1]);
  });

  it('sits where its pair rows put it, and nowhere where they left it with no distance', () => {
    const W = '00084+2905';
    const at = (named: ComponentPlacement | null) => standaloneRow(xid(W, 'C', null), { ...unplacedCtx, indices: indices(), placement: {
      ...nowhere, components: new Map([[componentKey(W, 'C'), named]]), systems: new Map([[W, placed(1000)]]),
    } });
    expect(at(placed(100)).distPc).toBe(10);
    expect([at(null).distPc, at(null).astrometryVia]).toEqual([null, 'unresolved']);
  });

  it('keeps its own parallax where its pair rows left it with no distance', () => {
    const W = '00084+2905';
    const hip2 = new Map([[677, hip2AstrometryRow({ ref: sourceRowRef(HIP2, 677), plxMas: 20 })]]);
    const r = standaloneRow(xid(W, 'C', null, 677), { ...unplacedCtx, indices: indices({ hip2 }), placement: {
      ...nowhere, components: new Map([[componentKey(W, 'C'), null]]), systems: new Map([[W, placed(1000)]]),
    } });
    expect([r.distPc, r.astrometryVia]).toEqual([50, 'hip2_long_baseline']);
  });

  it('reads the close-companion gate off its source\'s pair rows elsewhere in the system (HIP 44248)', () => {
    const ix = indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '5', pmraMasyr: 10, pmdecMasyr: 10 })]),
      hip2: new Map([[44248, hip2AstrometryRow({ ref: sourceRowRef(HIP2, 44248), plxMas: 60, pmRaMasyr: 200, pmDeMasyr: 10 })]]),
    });
    const via = (closestCompanion: ReadonlyMap<string, number>) => standaloneRow(
      xid('09006+4147', 'AB', '5', 44248), { ...unplacedCtx, bailerJones: posteriors({ 5: 100 }), indices: ix, closestCompanion },
    ).astrometryVia;
    expect([via(new Map([['5', 0.4]])), via(new Map())]).toEqual(['hip2_long_baseline', 'gaia_5p']);
  });
});
