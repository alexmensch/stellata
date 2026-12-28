import { describe, expect, it } from 'vitest';

import { angularSeparationArcsec, unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { gaia5pRow } from './load-fixture';
import { calibrateGaiaRows } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { emptyGlieseIndex, parseGlieseTsv } from '../../catalog/gliese-parse-pure';
import { GL_863_1_A, GL_863_1_A_TSV_ROW, glieseTsv } from '../../catalog/gliese-fixture';
import { GLIESE } from '../../catalog/gliese-source';
import { hip2At } from '../resolve/resolve-fixture';
import { buildManifestIndex, type ManifestPositionSources } from './manifest-stars-pure';

const record = (over: { hip?: number | null; tyc?: string | null; gaiaSourceId?: string | null; gl?: string | null; hd?: number | null }) =>
  ({ hip: null, tyc: null, gaiaSourceId: null, gl: null, hd: null, ...over });

const sources = (over: Partial<ManifestPositionSources> = {}): ManifestPositionSources =>
  ({ gaiaAstrometry: new Map(), hip2: new Map(), nss: new Map(), tycho2: new Map(), ...over });

const index = (records: Parameters<typeof buildManifestIndex>[0], src: ManifestPositionSources, gliese = emptyGlieseIndex()) =>
  buildManifestIndex(records, src, gliese);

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
    expect(idx.stars[0].hasPm).toBe(true);
  });

  it('marks a position whose source states no proper motion', () => {
    const idx = index([record({ hip: 7 })], sources({ hip2: hip2At({ hip: 7, ra: 100, dec: 0 }) }));
    expect(idx.stars[0].hasPm).toBe(false);
  });

  it('keys each record\'s V/70A trigonometric parallax on its HIP and its source, never an estimated one', () => {
    const gliese = parseGlieseTsv(glieseTsv(
      GL_863_1_A_TSV_ROW,
      ['Gl 9', '', '9.0', '', '', '20.0', '4.0', 'r'].join('\t'),
    ), GLIESE);
    const idx = index([
      record({ hip: 111293, gl: 'Gl 863.1A' }), record({ gaiaSourceId: '5', gl: 'Gl 863.1A' }), record({ hip: 9, gl: 'Gl 9' }),
    ], sources(), gliese);
    expect(idx.hipToGliese.get(111293)?.parallax).toEqual(GL_863_1_A.parallax);
    expect(idx.srcToGliese.get('5')?.ref.row).toBe('863.1A');
    expect(idx.hipToGliese.has(9)).toBe(false);
  });
});
