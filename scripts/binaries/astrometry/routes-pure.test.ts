import { describe, expect, it } from 'vitest';
import { sameEpoch } from '../../catalog/measured-position/measured-position-pure';

import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { HIP2, type Hip2AstrometryRow } from '../../catalog/sources/hip2-source';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../src/astro-core/astronomy-constants';
import { wdsPair } from '../../wds/wds-fixture';
import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';
import { ATHYG_CLASSIC_IDS } from '../../catalog/spine/athyg-classic-ids-source';
import type { AthygRow } from '../load/athyg-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { gaia5pRow } from '../load/load-fixture';
import type { DecomposedPair } from '../resolve/components-pure';
import { OWN } from '../multiples-record-pure';
import { astrometryMap, athygAt, decomposed, indices, pairAt, resolved, type Side } from '../resolve/resolve-fixture';
import { nssRow } from '../orbits/nss-fixture';
import { athygDirectionAtEpoch, minRhoPerSource, routeAstrometry, routePairs, type ComponentAstrometry, type MeasuredAstrometry } from './routes-pure';
import { angularSeparationArcsec, raDecFromUnitVector, unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';
import { parseGlieseTsv } from '../../catalog/gliese-parse-pure';
import { GLIESE } from '../../catalog/gliese-source';
import { GL_863_1_A, GL_863_1_A_TSV_ROW, glieseTsv } from '../../catalog/gliese-fixture';
import { cns5Astrometry } from '../../catalog/classic-ids/cns5-fixture';
import { emptySimbadValueIndex, type SimbadValueIndex } from '../../catalog/simbad/simbad-values-parse';
import { SIMBAD_VALUES } from '../../catalog/simbad/simbad-values-source';
import { v70aJ2000At } from '../../catalog/gliese-astrometry-pure';

const hip2Map = (rows: readonly (readonly [number, Partial<Hip2AstrometryRow>])[]): Map<number, Hip2AstrometryRow> =>
  new Map(rows.map(([hip, over]) => [hip, hip2AstrometryRow({ ref: sourceRowRef(HIP2, hip), ...over })]));

const nssFor = (...ids: string[]) => new Map(ids.map((id) => [id, nssRow({ sourceId: id, period: 100 })]));

const measured = (a: ComponentAstrometry): MeasuredAstrometry => {
  if (a.astrometryVia === 'unresolved') throw new Error('unresolved');
  return a;
};

describe('routeAstrometry', () => {
  it('leaves a component with no source and no HIP unresolved', () => {
    expect(routeAstrometry(resolved(), null, indices())).toEqual({ astrometryVia: 'unresolved' });
  });

  it('leaves a source the pull misses unresolved when no HIP reaches HIP2', () => {
    expect(routeAstrometry(resolved({ gaiaSourceId: '42' }), 1, indices()).astrometryVia).toBe('unresolved');
    expect(routeAstrometry(resolved({ hip: 99 }), null, indices()).astrometryVia).toBe('unresolved');
  });

  it('routes a Gaia-saturated primary with a HIP to HIP2, at J1991.25 (Sirius)', () => {
    const a = measured(routeAstrometry(
      resolved({ hip: 32349 }), null, indices({ hip2: hip2Map([[32349, { pmRaMasyr: -546, pmDeMasyr: -1223 }]]) }),
    ));
    expect(a.astrometryVia).toBe('hip2_long_baseline');
    expect(a.position.motion?.pmRaMasyr).toBe(-546);
    expect(a.position.epoch).toEqual(sameEpoch(HIPPARCOS_EPOCH_JYEAR));
    expect(a.from.map(sourceRowRefText)).toEqual(['i311:32349']);
  });

  it('falls back to HIP2 when the source is outside the pull', () => {
    const a = routeAstrometry(resolved({ gaiaSourceId: '42', hip: 99 }), null, indices({ hip2: hip2Map([[99, {}]]) }));
    expect(a.astrometryVia).toBe('hip2_long_baseline');
  });

  it('routes a position-only Gaia row to HIP2 when HIP2 covers it (Castor AB)', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000', hip: 36850 }), null, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', parallaxMas: null, parallaxErrorMas: null })]),
      hip2: hip2Map([[36850, { plxMas: 64.12 }]]),
    })));
    expect(a.astrometryVia).toBe('hip2_long_baseline');
    expect(a.parallaxMas).toBe(64.12);
  });

  it('keeps a position-only Gaia row as gaia_2p, parallax absent, when HIP2 misses', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000', hip: 99 }), null, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', parallaxMas: null, parallaxErrorMas: null })]),
    })));
    expect(a.astrometryVia).toBe('gaia_2p');
    expect(a.parallaxMas).toBeNull();
  });

  it('defaults to gaia_5p, the row\'s own values at its own epoch', () => {
    const row = gaia5pRow({ sourceId: '42', raDeg: 12, pmraMasyr: 7 });
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '42' }), null, indices({ srcToAstrometry: astrometryMap([row]) })));
    expect(a).toMatchObject({ astrometryVia: 'gaia_5p', position: { raDeg: 12, epoch: sameEpoch(2016), motion: { pmRaMasyr: 7 } } });
    expect(a.from.map(sourceRowRefText)).toEqual(['gaia-dr3-astrometry:42']);
  });

  it('tags an NSS source with an unreliable 5p fit gaia_nss_systemic, on either indicator', () => {
    const route = (over: Partial<GaiaAstrometryRow>): ComponentAstrometry => routeAstrometry(resolved({ gaiaSourceId: '7' }), null, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '7', ...over })]), srcToNss: nssFor('7'),
    }));
    expect(route({ ruwe: 2.5 }).astrometryVia).toBe('gaia_nss_systemic');
    expect(route({ ipdFracMultiPeak: 5 }).astrometryVia).toBe('gaia_nss_systemic');
    expect(route({}).astrometryVia).toBe('gaia_5p');
  });

  const pmCase = (rho: number, gaia: Partial<GaiaAstrometryRow>, hip2: Partial<Hip2AstrometryRow>, hipToGaia = true): ComponentAstrometry =>
    routeAstrometry(resolved({ gaiaSourceId: '1000' }), rho, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', ...gaia })]),
      hipToGaia: new Map(hipToGaia ? [[999, '1000']] : []),
      hip2: hip2Map([[999, hip2]]),
    }));

  it('takes HIP2 for a close pair whose PMs disagree by more than 50 mas/yr on either axis', () => {
    const ra = measured(pmCase(3, { pmraMasyr: -462, pmdecMasyr: -914 }, { pmRaMasyr: -546, pmDeMasyr: -1223 }));
    expect(ra.astrometryVia).toBe('hip2_long_baseline');
    expect(ra.position.motion?.pmRaMasyr).toBe(-546);
    expect(pmCase(2, { pmraMasyr: 10, pmdecMasyr: -100 }, { pmRaMasyr: 15, pmDeMasyr: -200 }).astrometryVia).toBe('hip2_long_baseline');
  });

  it('keeps Gaia for a wide pair, agreeing PMs, or a source no HIP reaches', () => {
    expect(pmCase(50, { pmraMasyr: 10, pmdecMasyr: 10 }, { pmRaMasyr: 100, pmDeMasyr: 100 }).astrometryVia).toBe('gaia_5p');
    expect(pmCase(1, { pmraMasyr: 10, pmdecMasyr: 10 }, { pmRaMasyr: 15, pmDeMasyr: 5 }).astrometryVia).toBe('gaia_5p');
    expect(pmCase(1, { pmraMasyr: 10, pmdecMasyr: 10 }, { pmRaMasyr: 200, pmDeMasyr: 200 }, false).astrometryVia).toBe('gaia_5p');
  });

  it('prefers NSS-systemic over HIP2 when both would fire', () => {
    const a = routeAstrometry(resolved({ gaiaSourceId: '1000' }), 1, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', ruwe: 2, pmraMasyr: 10, pmdecMasyr: 10 })]),
      srcToNss: nssFor('1000'),
      hipToGaia: new Map([[999, '1000']]),
      hip2: hip2Map([[999, { pmRaMasyr: 200, pmDeMasyr: 200 }]]),
    }));
    expect(a.astrometryVia).toBe('gaia_nss_systemic');
  });
});

describe('routeAstrometry — each quantity by its own order', () => {
  const GJ = 'Gl 863.1A';
  const { raDeg, decDeg } = GL_863_1_A.gaiaJ2016;
  const gliese = parseGlieseTsv(glieseTsv(GL_863_1_A_TSV_ROW), GLIESE);
  const pm = v70aJ2000At(GL_863_1_A.astrometryB1950, 2000);
  const positionOnly = gaia5pRow({ sourceId: '1000', raDeg, decDeg, parallaxMas: null, parallaxErrorMas: null, pmraMasyr: null, pmdecMasyr: null });
  const gjOn = (sourceId: string) => ({ bySource: new Map([[sourceId, { tyc: null, gl: GJ }]]) });
  const SIMBAD_REF = sourceRowRef(SIMBAD_VALUES, 1);
  const simbadOnHip = (hip: number): SimbadValueIndex => ({
    ...emptySimbadValueIndex(),
    byHip: new Map([[hip, {
      rv: null, parallax: null,
      astrometry: { raDeg: 338, decDeg: 53, cooBibcode: 'x', pm: { pmRaMasyr: 1368, pmDecMasyr: 111, bibcode: 'x', ref: SIMBAD_REF }, ref: SIMBAD_REF },
    }]]),
  });

  it('keeps Gaia\'s place on a position-only row, with V/70A\'s parallax and motion, citing both (Gl 747 A\'s shape)', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000' }), null, indices({
      srcToAstrometry: astrometryMap([positionOnly]), manifestDesignations: gjOn('1000'), gliese,
    })));
    expect(a).toMatchObject({
      astrometryVia: 'gaia_2p', position: { raDeg, decDeg, epoch: sameEpoch(2016), motion: { pmRaMasyr: pm.pmRaMasyr, pmDecMasyr: pm.pmDecMasyr } }, parallaxVia: 'gliese_plx', parallaxMas: GL_863_1_A.parallax.mas,
    });
    expect(a.from.map(sourceRowRefText)).toEqual(['gaia-dr3-astrometry:1000', 'v70a:863.1A']);
  });

  it('takes CNS5\'s motion above V/70A\'s', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000' }), null, indices({
      srcToAstrometry: astrometryMap([positionOnly]), manifestDesignations: gjOn('1000'), gliese,
      cns5: new Map([['863.1A', cns5Astrometry({ parallax: null })]]),
    })));
    expect([a.position.motion?.pmRaMasyr, a.position.motion?.pmDecMasyr, a.parallaxVia]).toEqual([50, -20, 'gliese_plx']);
  });

  it('places a HIP neither Gaia nor HIP2 reaches on SIMBAD\'s position and V/70A\'s parallax (HIP 111293)', () => {
    const a = measured(routeAstrometry(resolved({ hip: 111293 }), null, indices({
      manifestDesignations: { byHip: new Map([[111293, { tyc: null, gl: GJ }]]) }, gliese, simbadValues: simbadOnHip(111293),
    })));
    expect(a).toMatchObject({ astrometryVia: 'simbad', position: { raDeg: 338, decDeg: 53, epoch: sameEpoch(2000), motion: { pmRaMasyr: 1368 } }, parallaxVia: 'gliese_plx' });
  });

  it('reads HIP2\'s motion but Gaia\'s smaller-error parallax for a close pair whose motions disagree (HIP 57146)', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000', hip: 57146 }), 2.7, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', parallaxMas: 17.39, parallaxErrorMas: 0.017, pmraMasyr: -180, pmdecMasyr: 60 })]),
      hip2: hip2Map([[57146, { plxMas: 187.2, plxErrorMas: 37.48, pmRaMasyr: -320, pmDeMasyr: 204 }]]),
    })));
    expect([a.astrometryVia, a.position.motion?.pmRaMasyr, a.parallaxVia]).toEqual(['hip2_long_baseline', -320, 'gaia_dr3_inversion']);
  });

  it('keeps Gaia\'s place under HIP2\'s smaller-error parallax', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000', hip: 3092 }), null, indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '1000', gMag: 2.9, parallaxMas: 31.57, parallaxErrorMas: 0.45 })]),
      hip2: hip2Map([[3092, { plxMas: 30.91, plxErrorMas: 0.15 }]]),
    })));
    expect([a.astrometryVia, a.parallaxVia, a.parallaxMas]).toEqual(['gaia_5p', 'hip2_parallax', 30.91]);
  });

  it('refuses a HIP2 parallax below the S/N floor, and AT-HYG never returns it (HIP 5165)', () => {
    const row = athygAt({ ra: 16.5, dec: -46.7, hip: 5165, distPc: 1000 / 0.12 });
    const idx = indices({ athyg: [row], hip2: hip2Map([[5165, { raDeg: 16.5, decDeg: -46.7, plxMas: 0.12, plxErrorMas: 14.62 }]]) });
    const p = decomposed(pairAt({ ra: 16.5, dec: -46.7, rhoLast: 0.3, thetaLast: 0 }), { primary: { gaiaSourceId: null, hip: 5165 } });
    const r = routePairs([p], idx, [row]);
    const a = measured(r.astrometry.get(r.pairs[0])!.primary);
    expect([a.astrometryVia, a.parallaxVia, a.parallaxMas]).toEqual(['hip2_long_baseline', null, null]);
    expect(a.parallaxRefusals.map((x) => [x.tier, x.reason, x.mas])).toEqual([['hip2_parallax', 'below_sn_floor', 0.12]]);
  });

  it('gives an identifier-less partner what the shared orders give the star it matched, a refusal included (23328-1651 C)', () => {
    const at = { ra: 353.1, dec: -16.8 };
    const row = athygAt({ ...at, hip: 116191, distPc: 1000 / 5.16 });
    const p = decomposed(pairAt({ ...at, rhoLast: 0.6, thetaLast: 0 }), { primary: { gaiaSourceId: null, hip: 116191 }, secondary: { gaiaSourceId: null } });
    const route = (gl: string | null) => {
      const r = routePairs([p], indices({
        athyg: [row], hip2: hip2Map([[116191, { plxMas: 5.16, plxErrorMas: 34.71 }]]), gliese,
        manifestDesignations: { bySource: new Map(), byHip: new Map([[116191, { tyc: null, gl }]]) },
      }), [row]);
      return measured(r.astrometry.get(r.pairs[0])!.secondary);
    };
    expect([route(null).parallaxVia, route(null).parallaxRefusals.map((x) => x.reason)]).toEqual([null, ['below_sn_floor']]);
    expect([route('Gl 863.1A').parallaxVia, route('Gl 863.1A').parallaxMas]).toEqual(['gliese_plx', GL_863_1_A.parallax.mas]);
  });

  it('routes a matched row\'s own HIP rather than read AT-HYG\'s copy of its distance', () => {
    const at = { ra: 100, dec: 20 };
    const row = athygAt({ ...at, hip: 7, distPc: 175.7 });
    const p = decomposed(pairAt({ ...at, rhoLast: 0.3, thetaLast: 0 }), { primary: { gaiaSourceId: null }, secondary: { gaiaSourceId: null } });
    const r = routePairs([p], indices({ athyg: [row], hip2: hip2Map([[7, { plxMas: 5.69, plxErrorMas: 10.99 }]]) }), [row]);
    const a = measured(r.astrometry.get(r.pairs[0])!.primary);
    expect([a.astrometryVia, a.parallaxMas]).toEqual(['hip2_long_baseline', null]);
    expect(a.from.map(sourceRowRefText)).toContain(sourceRowRefText(row.ref));
  });

  it('refuses a curated-out Gaia fit where SIMBAD cites it, and keeps SIMBAD\'s other values (Sirius B)', () => {
    const GAIA_EDR3 = '2020yCat.1350....0G';
    const route = (bibcode: string) => routeAstrometry(resolved({ gaiaSourceId: '1000' }), null, indices({
      excludedSources: new Set(['1000']),
      simbadValues: { ...emptySimbadValueIndex(), bySourceId: new Map([['1000', {
        rv: null, parallax: { mas: 374.4896, errMas: 0.2313, bibcode, ref: SIMBAD_REF },
        astrometry: { raDeg, decDeg, cooBibcode: bibcode, pm: { pmRaMasyr: -461.571, pmDecMasyr: -914.52, bibcode, ref: SIMBAD_REF }, ref: SIMBAD_REF },
      }]]) },
    }));
    expect(route(GAIA_EDR3).astrometryVia).toBe('unresolved');
    expect(measured(route('2017ApJ...840...70B'))).toMatchObject({ astrometryVia: 'simbad', parallaxVia: 'simbad_plx' });
  });

  it('reads the Gaia source of a matched row\'s HIP where the row states none (22360-0050 E)', () => {
    const at = { ra: 100, dec: 20 };
    const row = athygAt({ ...at, hip: 7, distPc: 17 });
    const p = decomposed(pairAt({ ...at, rhoLast: 0.3, thetaLast: 0 }), { primary: { gaiaSourceId: null }, secondary: { gaiaSourceId: null } });
    const r = routePairs([p], indices({
      athyg: [row], hip2: hip2Map([[7, { plxMas: 58, plxErrorMas: 3 }]]), hipToGaia: new Map([[7, '42']]),
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42', parallaxMas: 60, parallaxErrorMas: 0.05 })]),
    }), [row]);
    expect(measured(r.astrometry.get(r.pairs[0])!.primary)).toMatchObject({ astrometryVia: 'gaia_5p', parallaxVia: 'gaia_dr3_inversion' });
  });

  it('looks a component up by the record its Gaia source binds before the one its HIP names', () => {
    const a = measured(routeAstrometry(resolved({ gaiaSourceId: '1000', hip: 7 }), null, indices({
      srcToAstrometry: astrometryMap([positionOnly]), gliese,
      manifestDesignations: { ...gjOn('1000'), byHip: new Map([[7, { tyc: null, gl: 'Gl 1' }]]) },
    })));
    expect(a.parallaxVia).toBe('gliese_plx');
  });
});

const ab = (components: string, rhoLast: number | null, primary: Side, secondary: Side = {}): DecomposedPair =>
  decomposed(wdsPair({ wdsId: 'X', discoverer: 'D', components, rhoLast, thetaLast: 0, precise: null }), {
    primary: { gaiaSourceId: null, ...primary },
    secondary: { gaiaSourceId: null, ...secondary },
  });

describe('minRhoPerSource', () => {
  it('takes the tightest ρ across the pair rows a source sits in', () => {
    expect(minRhoPerSource([ab('AB', 2, { gaiaSourceId: '42' }), ab('AC', 50, { gaiaSourceId: '42' })]).get('42')).toBe(2);
  });

  it('skips a pair with no ρ', () => {
    expect(minRhoPerSource([ab('AB', null, { gaiaSourceId: '7' })]).has('7')).toBe(false);
  });
});

describe('routePairs', () => {
  const astrometryOf = (r: ReturnType<typeof routePairs>): ComponentAstrometry[] =>
    r.pairs.flatMap((p) => [r.astrometry.get(p)!.primary, r.astrometry.get(p)!.secondary]);

  it('keys each side\'s route by its pair', () => {
    const r = routePairs([ab('AB', 10, { gaiaSourceId: '42' })], indices({ srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42' })]) }), []);
    expect(astrometryOf(r).map((a) => a.astrometryVia)).toEqual(['gaia_5p', 'unresolved']);
  });

  it('routes every row of a source by its tightest ρ', () => {
    const idx = indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42', pmraMasyr: 10, pmdecMasyr: 10 })]),
      hipToGaia: new Map([[99, '42']]),
      hip2: hip2Map([[99, { pmRaMasyr: 200, pmDeMasyr: 10 }]]),
    });
    const r = routePairs([ab('AB', 2, { gaiaSourceId: '42' }), ab('AC', 50, { gaiaSourceId: '42' })], idx, []);
    expect(r.pairs.map((p) => r.astrometry.get(p)!.primary.astrometryVia)).toEqual(['hip2_long_baseline', 'hip2_long_baseline']);
  });
});

describe('athygDirectionAtEpoch', () => {
  it('carries α Cen A\'s J1991.25 row to the WDS J2000 coord', () => {
    const row = athygAt({ ra: 219.92041, dec: -60.83515, hip: 71683, pmRaMasyr: -3678.19, pmDecMasyr: 481.84 });
    const { raDeg, decDeg } = raDecFromUnitVector(athygDirectionAtEpoch(row, WDS_PRECISE_COORD_EPOCH));
    expect(raDeg).toBeCloseTo(219.9021, 3);
    expect(decDeg).toBeCloseTo(-60.834, 3);
  });

  it('leaves a row with no PM where it is', () => {
    expect(athygDirectionAtEpoch(athygAt({ ra: 100, dec: 20 }), 2000)).toEqual(unitVectorFromRaDec(100, 20));
  });

  it('moves a low-PM row far less than the match tolerance', () => {
    const moved = athygDirectionAtEpoch(athygAt({ ra: 100, dec: 0, pmRaMasyr: 10, pmDecMasyr: 10 }), 2000);
    expect(angularSeparationArcsec(moved, unitVectorFromRaDec(100, 0))).toBeLessThan(0.5);
  });
});

describe('routePairs — the AT-HYG position fallback', () => {
  const XI_UMA = { ra: 169.5454, dec: 31.5292 };
  const at = (ra: number, dec: number, over: Partial<AthygRow> = {}): AthygRow => athygAt({ ra, dec, ...over });
  const pairOf = (ra: number, dec: number, rhoLast: number | null, thetaLast: number | null, sides: { primary: Side; secondary?: Side }): DecomposedPair =>
    decomposed(pairAt({ wdsId: '11182+3132', components: 'AB', ra, dec, rhoLast, thetaLast }), {
      primary: sides.primary,
      secondary: { gaiaSourceId: null, ...sides.secondary },
    });

  it('places both sides of a ξ UMa-shape pair Gaia and HIP2 both miss, parallax from the row\'s distance', () => {
    const row = at(XI_UMA.ra, XI_UMA.dec, { distPc: 10.4, pmRaMasyr: -425.24, pmDecMasyr: -581.01, ref: sourceRowRef(ATHYG_CLASSIC_IDS, 61174) });
    const p = pairOf(XI_UMA.ra, XI_UMA.dec, 2.6, 135, {
      primary: { gaiaSourceId: '756853643638639104', hip: 55203 },
      secondary: { gaiaSourceId: '756853643637996160', resolveVia: 'simbad_xid' },
    });
    const r = routePairs([p], indices({ athyg: [row] }), [row]);
    const a = r.astrometry.get(r.pairs[0])!;
    expect([a.primary.astrometryVia, a.secondary.astrometryVia]).toEqual(['athyg_position', 'athyg_position']);
    expect(measured(a.primary).parallaxMas).toBeCloseTo(1000 / 10.4, 9);
    expect(measured(a.primary).position.epoch).toEqual(sameEpoch(HIPPARCOS_EPOCH_JYEAR));
    expect(measured(a.secondary).from.map(sourceRowRefText)).toEqual(['athyg:61174']);
  });

  it('records the matched row on a component that had none, and only there', () => {
    const row = at(XI_UMA.ra, XI_UMA.dec, { distPc: 10.4 });
    const own = at(0, 0, { distPc: 3 });
    const p = pairOf(XI_UMA.ra, XI_UMA.dec, 2.6, 90, { primary: { gaiaSourceId: '1' }, secondary: { gaiaSourceId: '2', athygRow: own } });
    const r = routePairs([p], indices({ athyg: [row] }), [row]);
    expect(r.pairs[0].primary.athyg).toEqual({ value: row, origin: OWN });
    expect(r.pairs[0].secondary.athyg?.value).toBe(own);
  });

  it('runs only where the Gaia / HIP2 cascade left a component unresolved', () => {
    const row = at(100, 20, { gaia: '42', hip: 32349, distPc: 50 });
    const gaiaPair = pairOf(100, 20, 5, 0, { primary: { gaiaSourceId: '42' } });
    const hipPair = pairOf(100, 20, 10, 0, { primary: { gaiaSourceId: null, hip: 32349 } });
    const idx = indices({
      athyg: [row], srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42' })]), hip2: hip2Map([[32349, {}]]),
    });
    const r = routePairs([gaiaPair, hipPair], idx, [row]);
    expect(r.pairs.map((p) => r.astrometry.get(p)!.primary.astrometryVia)).toEqual(['gaia_5p', 'hip2_long_baseline']);
  });

  it('leaves a component no AT-HYG row sits near, or no AT-HYG at all, unresolved', () => {
    const row = at(100, 20, { distPc: 5 });
    const p = pairOf(200, -40, 3, 0, { primary: { gaiaSourceId: '99' } });
    expect(routePairs([p], indices({ athyg: [row] }), [row]).astrometry.values().next().value!.primary.astrometryVia).toBe('unresolved');
    expect(routePairs([p], indices(), []).astrometry.values().next().value!.primary.astrometryVia).toBe('unresolved');
  });

  it('matches a high-PM GJ row on its stored J2000 coordinate (ξ UMa)', () => {
    const row = at(XI_UMA.ra, XI_UMA.dec, { distPc: 10.4, pmRaMasyr: -425.24, pmDecMasyr: -581.01 });
    const r = routePairs([pairOf(XI_UMA.ra, XI_UMA.dec, 2.6, 135, { primary: { gaiaSourceId: '1' } })], indices({ athyg: [row] }), [row]);
    expect(measured(r.astrometry.get(r.pairs[0])!.primary)).toMatchObject({ astrometryVia: 'athyg_position', position: { raDeg: XI_UMA.ra, decDeg: XI_UMA.dec } });
  });

  it('gives an unmeasured wide pair\'s secondary its primary\'s row, never a decoy where a ρ would land', () => {
    const rows = [at(100, 20, { distPc: 10 }), at(100, 20 + 999 / 3600, { distPc: 50 })];
    const p = pairOf(100, 20, null, null, { primary: { gaiaSourceId: '1' }, secondary: { gaiaSourceId: '2', resolveVia: 'simbad_xid' } });
    const a = routePairs([p], indices({ athyg: rows }), rows).astrometry.values().next().value!;
    expect(a.secondary.astrometryVia).toBe('athyg_position');
    expect(measured(a.secondary).parallaxMas).toBeCloseTo(100, 9);
  });

  it('leaves a row with no positive distance unresolved rather than invert zero', () => {
    const row = at(100, 20, { distPc: 0 });
    const r = routePairs([pairOf(100, 20, 3, 0, { primary: { gaiaSourceId: '99' } })], indices({ athyg: [row] }), [row]);
    expect(r.astrometry.get(r.pairs[0])!.primary.astrometryVia).toBe('unresolved');
  });

  it('refuses a row another letter of the system already binds by HIP', () => {
    const row = at(100, 20, { hip: 5, distPc: 10 });
    const owner = decomposed(pairAt({ wdsId: '11182+3132', components: 'CD', ra: 50, dec: 0, rhoLast: 30, thetaLast: 0 }), {
      primary: { gaiaSourceId: '9', resolveVia: 'simbad_xid', hip: 5 },
    });
    const r = routePairs([pairOf(100, 20, 3, 0, { primary: { gaiaSourceId: '99' } }), owner], indices({ athyg: [row] }), [row]);
    expect(r.siblingClaimed).toHaveLength(1);
    expect(r.siblingClaimed[0].component).toBe(r.pairs[0].primary);
    expect(r.siblingClaimed[0].hip).toBe(5);
    expect(r.astrometry.get(r.pairs[0])!.primary.astrometryVia).toBe('unresolved');
  });
});
