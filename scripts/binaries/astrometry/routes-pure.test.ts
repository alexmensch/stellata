import { describe, expect, it } from 'vitest';
import { sameEpoch } from '../../catalog/measured-position/measured-position-pure';

import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { HIP2, type Hip2AstrometryRow } from '../../catalog/sources/hip2-source';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../src/astro-core/astronomy-constants';
import { wdsPair } from '../../wds/wds-fixture';
import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { gaia5pRow } from '../load/load-fixture';
import type { DecomposedPair } from '../resolve/components-pure';
import { astrometryMap, decomposed, indices, resolved, type Side } from '../resolve/resolve-fixture';
import { nssRow } from '../orbits/nss-fixture';
import { minRhoPerSource, routeAstrometry, routePairs, type ComponentAstrometry, type MeasuredAstrometry } from './routes-pure';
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

  it('refuses a HIP2 parallax below the S/N floor (HIP 5165)', () => {
    const a = measured(routeAstrometry(resolved({ hip: 5165 }), null, indices({ hip2: hip2Map([[5165, { plxMas: 0.12, plxErrorMas: 14.62 }]]) })));
    expect([a.astrometryVia, a.parallaxVia, a.parallaxMas]).toEqual(['hip2_long_baseline', null, null]);
    expect(a.parallaxRefusals.map((x) => [x.tier, x.reason, x.mas])).toEqual([['hip2_parallax', 'below_sn_floor', 0.12]]);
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
  it('keys each side\'s route by its pair', () => {
    const p = ab('AB', 10, { gaiaSourceId: '42' });
    const { primary, secondary } = routePairs([p], indices({ srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42' })]) })).get(p)!;
    expect([primary.astrometryVia, secondary.astrometryVia]).toEqual(['gaia_5p', 'unresolved']);
  });

  it('routes every row of a source by its tightest ρ', () => {
    const idx = indices({
      srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '42', pmraMasyr: 10, pmdecMasyr: 10 })]),
      hipToGaia: new Map([[99, '42']]),
      hip2: hip2Map([[99, { pmRaMasyr: 200, pmDeMasyr: 10 }]]),
    });
    const routed = routePairs([ab('AB', 2, { gaiaSourceId: '42' }), ab('AC', 50, { gaiaSourceId: '42' })], idx);
    expect([...routed.values()].map((a) => a.primary.astrometryVia)).toEqual(['hip2_long_baseline', 'hip2_long_baseline']);
  });
});
