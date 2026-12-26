import { describe, expect, it } from 'vitest';

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import { gaiaBMinusV } from '../../catalog/photometry/colour-index-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { rielloVMagnitude } from '../../catalog/photometry/v-magnitude-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { athygRow, gaia5pRow } from '../load/load-fixture';
import type { IdentifierIndices } from '../load/indices-pure';
import type { AthygRow } from '../load/athyg-pure';
import { astrometryMap, indices, resolved } from '../resolve/resolve-fixture';
import { componentPhotometry, photometryKeys, type PhotometricSide } from './component-photometry-pure';

const printed = (hip: number, value: number) => new Map([[hip, { value, ref: sourceRowRef(HIP_PHOTOMETRY, hip) }]]);
const gaia = (sourceId: string, over: Parameters<typeof gaia5pRow>[0] = {}) =>
  gaia5pRow({ sourceId, gMag: 8, bpMag: 8.4, rpMag: 7.4, ...over });
const HD_RECORD = (sourceId: string) => ({ bySource: new Map([[sourceId, null]]) });

const side = (ix: IdentifierIndices, gaiaSourceId: string | null, hip: number | null = null, athyg: AthygRow | null = null): PhotometricSide =>
  ({ keys: photometryKeys(resolved({ gaiaSourceId, hip }), ix), athyg });

describe('componentPhotometry', () => {
  it('is the catalogue\'s own V and B−V for a Gaia row, at the given distance', () => {
    const row = gaia('1');
    const ix = indices({ srcToAstrometry: astrometryMap([row]) });
    const v = rielloVMagnitude(row);
    const bv = gaiaBMinusV(row);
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

  it('gives a secondary on its catalogued primary\'s source the system\'s light, tagged as such', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]), manifestHds: HD_RECORD('1') });
    const primary = side(ix, '1');
    expect(componentPhotometry(side(ix, '1'), primary, 10, ix).photometryVia).toBe('system_inherited');
  });

  it('leaves a shared source no record holds to both sides, for promotion to split (YY Gem)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]) });
    expect(componentPhotometry(side(ix, '1'), side(ix, '1'), 10, ix).photometryVia).toBe('gaia_riello');
  });

  it('counts a primary whose HIP is a record with no source as catalogued', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1')]), manifestHds: { bySource: new Map(), bySourcelessHip: new Map([[9, null]]) } });
    expect(componentPhotometry(side(ix, '1', 9), side(ix, '1', 9), 10, ix).photometryVia).toBe('system_inherited');
  });

  it('never reads a printed V off a HIP the primary holds as the secondary\'s own (VV Crv)', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2', { gMag: 2 })]), hipVMag: printed(61910, 5.17) });
    expect(componentPhotometry(side(ix, '2', 61910), side(ix, '1', 61910), 10, ix)).toEqual({ absmag: 5.17, ci: null, photometryVia: 'system_inherited' });
  });

  it('keeps a secondary\'s own Gaia light beside a shared HIP', () => {
    const ix = indices({ srcToAstrometry: astrometryMap([gaia('1'), gaia('2')]), hipVMag: printed(9, 5.17), manifestHds: HD_RECORD('1') });
    expect(componentPhotometry(side(ix, '2', 9), side(ix, '1', 9), 10, ix).photometryVia).toBe('gaia_riello');
  });

  it('ranks AT-HYG last, reading its V at the row\'s distance', () => {
    const row = athygRow({ vMag: 7, ci: 0.6, absmag: 99 });
    const ix = indices({});
    expect(componentPhotometry(side(ix, null, null, row), null, 10, ix)).toEqual({ absmag: 7, ci: 0.6, photometryVia: 'athyg' });
  });
});
