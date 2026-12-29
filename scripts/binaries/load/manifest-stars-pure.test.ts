import { describe, expect, it } from 'vitest';

import { angularSeparationArcsec, unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { gaia5pRow } from './load-fixture';
import { calibrateGaiaRows } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { hip2At } from '../resolve/resolve-fixture';
import { buildManifestIndex as index } from './manifest-stars-pure';
import { emptyGlieseIndex } from '../../catalog/gliese-parse-pure';
import { emptySimbadValueIndex } from '../../catalog/simbad/simbad-values-parse';
import type { DirectionLookups } from '../../catalog/distance/direction-cascade';
import type { StarSources } from '../../catalog/distance/space-motion';
import { tycho2Row } from '../../catalog/tycho2-fixture';

const record = (over: { hip?: number | null; tyc?: string | null; gaiaSourceId?: string | null; gl?: string | null; hd?: number | null }) =>
  ({ hip: null, tyc: null, gaiaSourceId: null, gl: null, hd: null, ...over });

const sources = (over: Partial<DirectionLookups> = {}): StarSources => ({
  directions: { gaiaAstrometry: new Map(), hip2: new Map(), nss: new Map(), tycho2: new Map(), cns5: new Map(), ...over },
  gliese: emptyGlieseIndex(), simbadValues: emptySimbadValueIndex(), excludedGaiaFits: new Set(),
});


describe('buildManifestIndex', () => {
  it('maps each HIP to its derived source, and skips a HIP with none', () => {
    const idx = index([record({ hip: 1, gaiaSourceId: '11' }), record({ hip: 2 })], sources());
    expect([...idx.hipToGaia]).toEqual([[1, '11']]);
  });

  it('keys each record\'s HD by its source, and by its HIP only where it binds none', () => {
    const idx = index([
      record({ hip: 1, gaiaSourceId: '11', hd: 101 }), record({ hip: 2, hd: 102 }), record({ hip: 3 }),
    ], sources());
    expect([...idx.hds.bySource]).toEqual([['11', 101]]);
    expect([...idx.hds.bySourcelessHip]).toEqual([[2, 102], [3, null]]);
  });

  it('throws on a HIP or a Gaia source two records carry', () => {
    expect(() => index([record({ hip: 1 }), record({ hip: 1 })], sources())).toThrow(/HIP 1 on two records/);
    expect(() => index([record({ gaiaSourceId: '5' }), record({ hip: 2, gaiaSourceId: '5' })], sources())).toThrow(/source 5 on two records/);
  });

  it('places a record by its Gaia row, else its HIP2 row, and leaves out one no source places', () => {
    const idx = index([
      record({ gaiaSourceId: '11', hip: 1 }), record({ hip: 2 }), record({ gaiaSourceId: '33' }),
    ], sources({
      gaiaAstrometry: calibrateGaiaRows([['11', gaia5pRow({ sourceId: '11', raDeg: 10, decDeg: 5 })]]),
      hip2: hip2At({ hip: 1, ra: 50, dec: 5 }, { hip: 2, ra: 20, dec: -5 }),
    }));
    expect(idx.stars.map((s) => [s.gaia, s.hip, Math.round(s.raDeg)])).toEqual([['11', 1, 10], [null, 2, 20]]);
  });

  it('carries a HIP2 position from J1991.25 to the WDS epoch on its proper motion', () => {
    const idx = index([record({ hip: 7 })], sources({
      hip2: hip2At({ hip: 7, ra: 100, dec: 0, pmRaMasyr: 1000, pmDeMasyr: 0 }),
    }));
    expect(angularSeparationArcsec(idx.stars[0].readings[0], unitVectorFromRaDec(100, 0))).toBeCloseTo(8.75, 2);
    expect(idx.stars[0].placedBy).toBe('motion');
  });

  it('holds a star no catalogue states a motion for where it was measured', () => {
    const idx = index([record({ hip: 7 })], sources({ hip2: hip2At({ hip: 7, ra: 100, dec: 0 }) }));
    expect(idx.stars[0].placedBy).toBe('held_where_measured');
  });

  it('carries a Gaia source with no motion on the one another catalogue states, the motion it ships with', () => {
    const positionOnly = gaia5pRow({ sourceId: '11', raDeg: 100, decDeg: 0, parallaxMas: null, parallaxErrorMas: null, pmraMasyr: null, pmdecMasyr: null });
    const idx = index([record({ gaiaSourceId: '11', tyc: '1-1-1' })], sources({
      gaiaAstrometry: calibrateGaiaRows([['11', positionOnly]]), tycho2: new Map([['1-1-1', tycho2Row('1-1-1', { pmRaMasyr: 1000, pmDecMasyr: 0 })]]),
    }));
    expect(angularSeparationArcsec(idx.stars[0].readings[0], unitVectorFromRaDec(100, 0))).toBeCloseTo(16, 5);
    expect(idx.stars[0].placedBy).toBe('motion');
    expect(idx.motionless.get('11')?.motion).toMatchObject({ pmRaMasyr: 1000 });
  });

  it('keys each record\'s TYC and GJ on its source and on its HIP, and leaves out one carrying neither', () => {
    const idx = index([
      record({ hip: 111293, gl: 'Gl 863.1A' }), record({ hip: 9, gaiaSourceId: '5', tyc: '1-2-1' }), record({ hip: 10, gaiaSourceId: '6' }),
    ], sources());
    expect([...idx.designations.byHip]).toEqual([[111293, { tyc: null, gl: 'Gl 863.1A' }], [9, { tyc: '1-2-1', gl: null }]]);
    expect([...idx.designations.bySource]).toEqual([['5', { tyc: '1-2-1', gl: null }]]);
  });
});
