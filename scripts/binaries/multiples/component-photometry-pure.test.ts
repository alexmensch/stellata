import { describe, expect, it } from 'vitest';

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import { gaiaBMinusV } from '../../catalog/photometry/colour-index-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { rielloVMagnitude } from '../../catalog/photometry/v-magnitude-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { gaia5pRow } from '../load/load-fixture';
import type { IdentifierIndices } from '../load/indices-pure';
import { astrometryMap, indices, resolved } from '../resolve/resolve-fixture';
import { componentIdentifierStars } from '../identifier-stars/identifier-stars-pure';
import { inheritedFrom, type IdOrigin } from '../multiples-record-pure';
import { decomposed, biPair } from '../resolve/resolve-fixture';
import { componentPhotometry, ownPhotometryKeys, photometryKeys, type PhotometryKeys } from './component-photometry-pure';

const printed = (hip: number, value: number) => new Map([[hip, { value, ref: sourceRowRef(HIP_PHOTOMETRY, hip) }]]);
const gaia = (sourceId: string, over: Parameters<typeof gaia5pRow>[0] = {}) =>
  gaia5pRow({ sourceId, gMag: 8, bpMag: 8.4, rpMag: 7.4, ...over });
const HD_RECORD = (sourceId: string) => ({ bySource: new Map([[sourceId, null]]) });

type LitFixture = ReturnType<typeof indices>;

const side = (ix: IdentifierIndices, gaiaSourceId: string | null, hip: number | null = null): PhotometryKeys =>
  photometryKeys(resolved({ gaiaSourceId, hip }), ix);

const BLEND_OF_A = inheritedFrom('A', 'blend');
type Ids = readonly [gaiaSourceId: string | null, hip?: number | null, gaiaOrigin?: IdOrigin, hipOrigin?: IdOrigin];

/** The secondary's photometry at 10 pc in a pair of these two sides. */
function secondaryLight(ix: LitFixture, primary: Ids, secondary: Ids) {
  const bound = ([gaiaSourceId, hip, gaiaOrigin, hipOrigin]: Ids) => ({ gaiaSourceId, hip: hip ?? null, gaiaOrigin, hipOrigin });
  const pair = decomposed(biPair('WDS-1', 'AB', 1, 0), { primary: bound(primary), secondary: bound(secondary) });
  const starsOf = componentIdentifierStars([pair]);
  const [p, s] = [pair.primary, pair.secondary].map((c) => ({ c, stars: starsOf(c, pair) }));
  return componentPhotometry(photometryKeys(pair.secondary, ix), ownPhotometryKeys(s, p, ix), 10, ix);
}

describe('componentPhotometry', () => {
  it('is the catalogue\'s own V and B−V for a Gaia row, at the given distance', () => {
    const row = gaia('1');
    const ix = indices({ srcToAstrometry: astrometryMap([row]) });
    const v = rielloVMagnitude(row);
    const bv = gaiaBMinusV({ bpMinusRp: row.bpMag! - row.rpMag! });
    if (v.kind === 'refused' || bv.kind === 'refused') throw new Error('fixture outside the transforms\' range');
    expect(componentPhotometry(side(ix, '1'), null, 25, ix)).toEqual({ absmag: absoluteMagnitude(v.value, 25), ci: bv.value, photometryVia: 'gaia_riello' });
  });

  it('takes the printed Hipparcos V where the transform refuses a saturated Gaia row', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1', { gMag: 2 })]), hipVMag: printed(9, 2.1), hipBv: printed(9, 0.3) });
    expect(componentPhotometry(side(ix, '1', 9), null, 10, ix)).toEqual({ absmag: 2.1, ci: 0.3, photometryVia: 'printed_hip' });
  });

  it('is nothing without a distance or a tier', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]) });
    const none = { absmag: null, ci: null, photometryVia: 'none' };
    expect(componentPhotometry(side(ix, '1'), null, null, ix)).toEqual(none);
    expect(componentPhotometry(side(ix, null), null, 10, ix)).toEqual(none);
  });

  it('gives a secondary copying its catalogued primary\'s source the system\'s light, tagged as such', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]), manifestHds: HD_RECORD('1') });
    expect(secondaryLight(ix, ['1'], ['1', null, BLEND_OF_A]).photometryVia).toBe('system_inherited');
  });

  it('gives a secondary copying a source its own primary does not hold the donor\'s light, never as its own (15438-3528 BC)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2')]), manifestHds: HD_RECORD('1') });
    expect(secondaryLight(ix, [null], ['1', null, BLEND_OF_A]).photometryVia).toBe('system_inherited');
    expect(secondaryLight(ix, ['2'], ['1', null, BLEND_OF_A]).photometryVia).toBe('system_inherited');
  });

  it('leaves a shared source no record holds to both sides, for promotion to split (YY Gem)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]) });
    expect(secondaryLight(ix, ['1'], ['1', null, BLEND_OF_A]).photometryVia).toBe('gaia_riello');
  });

  it('counts a primary whose HIP is a record with no source as catalogued', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]), manifestHds: { bySource: new Map(), bySourcelessHip: new Map([[9, null]]) } });
    expect(secondaryLight(ix, ['1', 9], ['1', 9, BLEND_OF_A, BLEND_OF_A]).photometryVia).toBe('system_inherited');
  });

  it('never reads a printed V off a HIP entry the pair shares as the secondary\'s own, whichever end owns it (VV Crv, 23328-1651 BC)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2', { gMag: 2 })]), hipVMag: printed(61910, 5.17) });
    const system = { absmag: 5.17, ci: null, photometryVia: 'system_inherited' };
    expect(secondaryLight(ix, ['1', 61910], ['2', 61910])).toEqual(system);
    expect(secondaryLight(ix, ['1', 61910, undefined, inheritedFrom('B', 'blend')], ['2', 61910])).toEqual(system);
  });

  it('never reads a printed V off its primary\'s HIP reached by its own source\'s cross-match (09364+1856 B)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2', { gMag: 2 })]), hipVMag: printed(47148, 5.17), hipToGaia: new Map([[47148, '2']]) });
    expect(secondaryLight(ix, ['1', 47148], ['2']).photometryVia).toBe('system_inherited');
    expect(secondaryLight(ix, ['1'], ['2']).photometryVia).toBe('printed_hip');
  });

  it('keeps a secondary\'s own Gaia light beside a shared HIP', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2')]), hipVMag: printed(9, 5.17), manifestHds: HD_RECORD('1') });
    expect(secondaryLight(ix, ['1', 9], ['2', 9, undefined, BLEND_OF_A]).photometryVia).toBe('gaia_riello');
  });
});
