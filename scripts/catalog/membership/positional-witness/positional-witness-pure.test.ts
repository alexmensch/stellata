import { describe, expect, it } from 'vitest';

import { skyPositionAtEpoch } from '../../../../src/astro-core/equatorial-basis';
import type { V70aAstrometry } from '../../gliese-parse-pure';
import { separationArcsec } from '../../measured-position/measured-position-pure';
import { movingAt, stillAt } from '../../measured-position/measured-position-fixture';
import { TYCHO2_MEAN_EPOCH } from '../../measured-position/source-positions-pure';
import { hip2AstrometryRow } from '../../sources/hip2-fixture';
import { type ObservedPosition } from '../../tycho2-parse';
import { tycho2Row } from '../../tycho2-fixture';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../../src/astro-core/astronomy-constants';
import {
  HIPPARCOS_FORWARD_TOLERANCE_ARCSEC, HIPPARCOS_WITNESS_TOLERANCE_ARCSEC, V70A_WITNESS_TOLERANCE_ARCSEC, hipsNear, placedSource, placedSources, hipReadings, type NearHip,
  hipparcosNamesSource, witnessHipparcos, witnessV70a, type WitnessVerdict,
} from './positional-witness-pure';

const v70a = (raB1950Deg: number, decB1950Deg: number, pmArcsecYr: number, pmPaDeg: number): V70aAstrometry =>
  ({ raB1950Deg, decB1950Deg, pmArcsecYr, pmPaDeg });

/** A mean-solution entry placed at a Gaia DR3 source's J2000 position. */
function atGaiaSource(tyc: string, raDeg: number, decDeg: number, pmRaMasyr: number, pmDecMasyr: number) {
  const atJ2000 = skyPositionAtEpoch({ raDeg, decDeg }, { pmRaMasyr, pmDecMasyr }, 2016, TYCHO2_MEAN_EPOCH);
  return tycho2Row(tyc, atJ2000);
}

const hip = (raDeg: number, decDeg: number, pmRaMasyr: number, pmDecMasyr: number) => movingAt(raDeg, decDeg, HIPPARCOS_EPOCH_JYEAR, [pmRaMasyr, pmDecMasyr], 1);

const seps = (v: WitnessVerdict) => v.separations.map((s) => [s.tyc, Number(s.separationArcsec.toFixed(1))]);

describe('witnessV70a — the v70a_astrometry dispositions, against their Gaia sources', () => {
  it('matches Gl 852.1 to the source its disposition keeps, 0.7″ off', () => {
    const v = witnessV70a(
      v70a(333.721, 15.11, 0.226, 105.0),
      [atGaiaSource('gaia', 334.332478354, 15.359376989, 208.0508, -64.0310)],
    );
    expect(v.kind).toBe('match');
    expect(seps(v)).toEqual([['gaia', 0.7]]);
  });

  it('matches Gl 167.2 at 12.1″, the widest known match, inside the tolerance', () => {
    const v = witnessV70a(
      v70a(63.762, -26.177, 0.7, 58.6),
      [atGaiaSource('gaia', 64.290815626, -26.045320542, 607.9134, 349.7335)],
    );
    expect(v.kind).toBe('match');
    expect(seps(v)).toEqual([['gaia', 12.1]]);
    expect(12.1).toBeLessThan(V70A_WITNESS_TOLERANCE_ARCSEC);
  });

  it("finds none for Gl 629.3, whose V/70A position is a coordinate slip 99.9″ off", () => {
    const v = witnessV70a(
      v70a(248.137, -49.187, 0.599, 184.8),
      [atGaiaSource('gaia', 249.114517494, -49.312468180, -46.8117, -580.1031)],
    );
    expect(v.kind).toBe('none');
    expect(seps(v)).toEqual([['gaia', 99.9]]);
  });
});

describe('witnessV70a — against Tycho-2 entries', () => {
  // The spine puts Gl 369 on TYC 5483-335-1; V/70A's own place is 410″ from
  // it and 0.7″ from its neighbour, Tycho-2's 1.1″/yr star.
  it('names the entry the position lands on, not the one the cell sits on', () => {
    const v = witnessV70a(v70a(147.167, -12.075, 1.791, 143.4), [
      tycho2Row('5483-335-1', { raDeg: 147.67627427, decDeg: -12.3055527 }),
      tycho2Row('5483-418-1', { raDeg: 147.79017241, decDeg: -12.32987517 }),
    ]);
    expect(v).toMatchObject({ kind: 'match', tyc: '5483-418-1' });
    expect(seps(v)).toEqual([['5483-418-1', 0.7], ['5483-335-1', 410.4]]);
  });

  it('returns several when a close pair both fall inside the tolerance', () => {
    const supplement = (tyc: string, raDeg: number, decDeg: number) =>
      tycho2Row(tyc, { raDeg, decDeg, mean: null });
    const v = witnessV70a(v70a(168.208, -17.862, 0.754, 169.3), [
      supplement('6087-1752-1', 168.83081702, -18.14405623),
      supplement('6087-1753-1', 168.83622206, -18.1433214),
    ]);
    expect(v).toMatchObject({ kind: 'several', tycs: ['6087-1752-1', '6087-1753-1'] });
    expect(seps(v)).toEqual([['6087-1752-1', 5.4], ['6087-1753-1', 13.8]]);
  });

  it("reads a photocentre entry's observed cell, not the blend's mean position", () => {
    const photocentre = tycho2Row('1024-2212-2', {
      raDeg: 279.50029734, decDeg: 8.00067305, isPhotocentre: true,
      observed: { raDeg: 279.50013611, decDeg: 8.00051333, raEpoch: 1991.83, decEpoch: 1991.75 },
    });
    const atObserved = witnessV70a(v70a(279.0, 7.9, 0, 0), [photocentre]);
    const atMean = witnessV70a(v70a(279.0, 7.9, 0, 0), [
      tycho2Row('1024-2212-2', { raDeg: 279.50029734, decDeg: 8.00067305 }),
    ]);
    expect(seps(atObserved)).toEqual([['1024-2212-2', 415.4]]);
    expect(seps(atMean)).toEqual([['1024-2212-2', 415.2]]);
  });
});

describe("witnessHipparcos — HIP2 carried to each observed cell's own epochs", () => {
  it("splits a photocentre pair on the entries' observed cells", () => {
    const pair = (tyc: string, observed: ObservedPosition) =>
      tycho2Row(tyc, { raDeg: 279.50029734, decDeg: 8.00067305, isPhotocentre: true, observed });
    const v = witnessHipparcos(hip(279.50034459, 8.00073794, -1.2, -8.38), [
      pair('1024-2212-1', { raDeg: 279.50034139, decDeg: 8.00073056, raEpoch: 1991.84, decEpoch: 1991.75 }),
      pair('1024-2212-2', { raDeg: 279.50013611, decDeg: 8.00051333, raEpoch: 1991.83, decEpoch: 1991.75 }),
    ]);
    expect(v).toMatchObject({ kind: 'match', tyc: '1024-2212-1' });
    expect(seps(v)).toEqual([['1024-2212-1', 0.0], ['1024-2212-2', 1.1]]);
  });

  it('returns several when both entries sit inside the tolerance (HIP 7397)', () => {
    const supplement = (tyc: string, raDeg: number, decDeg: number) =>
      tycho2Row(tyc, { raDeg, decDeg, mean: null });
    const v = witnessHipparcos(hip(23.83990087, 11.43444409, 115.16, -38.82), [
      supplement('624-579-1', 23.83989367, 11.43441458),
      supplement('624-579-2', 23.83990957, 11.43447656),
    ]);
    expect(v).toMatchObject({ kind: 'several', tycs: ['624-579-1', '624-579-2'] });
    expect(v.separations.every((s) => s.separationArcsec <= HIPPARCOS_WITNESS_TOLERANCE_ARCSEC)).toBe(true);
  });

  it("carries a fast mover to the entry's epoch: HIP 2552 at 1.74″/yr", () => {
    const v = witnessHipparcos(hip(8.11171915, 67.23621557, 1738.21, -224.11), [
      tycho2Row('4027-802-1', {
        raDeg: 8.11256651, decDeg: 67.23511149, mean: null,
      }),
      tycho2Row('4027-803-1', {
        raDeg: 8.12272949, decDeg: 67.23559317,
        observed: { raDeg: 8.11229028, decDeg: 67.23618444, raEpoch: 1991.70, decEpoch: 1991.72 },
      }),
    ]);
    expect(v).toMatchObject({ kind: 'match', tyc: '4027-803-1' });
    expect(seps(v)).toEqual([['4027-803-1', 0.0], ['4027-802-1', 4.1]]);
  });

  it('returns none with every separation when no entry is inside the tolerance', () => {
    const v = witnessHipparcos(hip(10, 10, 0, 0), [
      tycho2Row('1-1-1', { raDeg: 10, decDeg: 10.001 }),
    ]);
    expect(v.kind).toBe('none');
    expect(seps(v)).toEqual([['1-1-1', 3.6]]);
  });
});

describe('a HIP against one Gaia source — the Gaia source carried back to J1991.25', () => {
  const gaia = (raDeg: number, decDeg: number, pmRaMasyr: number, pmDecMasyr: number) =>
    movingAt(raDeg, decDeg, 2016, [pmRaMasyr, pmDecMasyr]);

  it('names θ¹ Ori A, whose HIP2 proper motion is a blend', () => {
    const sep = separationArcsec(
      stillAt(83.81588707, -5.38727971, HIPPARCOS_EPOCH_JYEAR), gaia(83.815945223, -5.387314083, 1.3552, 0.2501),
    );
    expect(Number(sep.toFixed(3))).toBe(0.218);
    expect(hipparcosNamesSource(sep)).toBe(true);
  });

  it('names HIP 77442 at the milliarcsecond level', () => {
    const sep = separationArcsec(
      stillAt(237.14340123, 28.15677697, HIPPARCOS_EPOCH_JYEAR), gaia(237.143383235, 28.156696835, -2.8981, -11.703),
    );
    expect(Number(sep.toFixed(3))).toBe(0.015);
  });

  it('refuses HIP 83369, whose SIMBAD source sits a minute of arc away', () => {
    const sep = separationArcsec(
      stillAt(255.58473826, -48.9207986, HIPPARCOS_EPOCH_JYEAR), gaia(255.559248582, -48.914482882, -1.5753, -2.7333),
    );
    expect(Math.round(sep)).toBe(64);
    expect(hipparcosNamesSource(sep)).toBe(false);
  });

  it('names a source exactly at the tolerance and refuses one past it', () => {
    expect(hipparcosNamesSource(HIPPARCOS_WITNESS_TOLERANCE_ARCSEC)).toBe(true);
    expect(hipparcosNamesSource(HIPPARCOS_WITNESS_TOLERANCE_ARCSEC + 1e-9)).toBe(false);
  });
});

describe('hipsNear — HIP2 carried forward to a Gaia epoch', () => {
  const fPup = hip(114.34216624, -34.96857047, -14.21, 16.32);
  const near = hipsNear(new Map([[37096, fPup]]));
  const at = (raDeg: number, decDeg: number) => near(stillAt(raDeg, decDeg, 2016));
  const rounded = (hits: readonly NearHip[]) => hits.map((h) => [h.hip, Number(h.separationArcsec.toFixed(3))]);

  it('finds f Pup (HIP 37096) 0.221″ from the Gaia-only source the magnitude term admitted', () => {
    expect(rounded(at(114.342045348, -34.968397005))).toEqual([[37096, 0.221]]);
  });

  it('carries the HIP by its own proper motion: uncarried, the same source sits 0.719″ off', () => {
    const at1991 = near(stillAt(114.342045348, -34.968397005, HIPPARCOS_EPOCH_JYEAR));
    expect(rounded(at1991)).toEqual([[37096, 0.719]]);
  });

  it('finds nothing past the tolerance', () => {
    const offset = (HIPPARCOS_FORWARD_TOLERANCE_ARCSEC + 0.05) / 3600;
    expect(at(114.342045348, -34.968397005 + offset)).toEqual([]);
  });

  it('crosses cell boundaries, RA zero and the pole, nearest first', () => {
    const pair = hipsNear(new Map([
      [1, hip(359.99999, 0, 0, 0)],
      [2, hip(0.0001, 0, 0, 0)],
      [3, hip(10, 89.99999, 0, 0)],
    ]));
    expect(pair(stillAt(0.00005, 0, 2016)).map((h) => h.hip)).toEqual([2, 1]);
    expect(pair(stillAt(190, 89.99999, 2016)).map((h) => h.hip)).toEqual([3]);
  });
});

describe('placedSource', () => {
  const near = (...separations: number[]) => separations.map((separationArcsec, i) => ({ sourceId: String(i), separationArcsec }));

  it('names the nearest source inside the tolerance and at most half as far as the next, whatever the order', () => {
    expect(placedSource(near(0.95, 0.02))).toEqual({ sourceId: '1', separationArcsec: 0.02 });
    expect(placedSource(near(0.2, 0.4))).toMatchObject({ sourceId: '0' });
    expect(placedSource(near(0.3))).toMatchObject({ sourceId: '0' });
  });

  it('names none where two are comparably close, none is close, or there is none', () => {
    expect(placedSource(near(0.21, 0.4))).toBeNull();
    expect(placedSource(near(0.41, 5))).toBeNull();
    expect(placedSource([])).toBeNull();
  });
});

describe('hipsNear — the epoch a pair is met at', () => {
  const near = hipsNear(new Map([[7, hip(10, 0, 0, 100)]]));

  it('carries a source whose motion is the better known back, so HIP2\'s own barely enters', () => {
    const [hit] = near(movingAt(10, 0, 2016));
    expect(hit.separationArcsec).toBeCloseTo(0, 6);
  });

  it('carries HIP2 forward to a source with no motion', () => {
    expect(near(stillAt(10, 0, 2016))).toEqual([]);
    const [hit] = near(stillAt(10, 2.475 / 3600, 2016));
    expect(hit.separationArcsec).toBeCloseTo(0, 3);
  });

  it('meets a source whose motion is as poorly known halfway', () => {
    const [hit] = near(movingAt(10, 1.2375 / 3600, 2016, [0, 0], 1));
    expect(hit.separationArcsec).toBeCloseTo(0, 6);
  });
});

describe('placedSources', () => {
  const YEARS = 2016 - HIPPARCOS_EPOCH_JYEAR;
  const HIP = 2232;
  const hip2 = new Map([[HIP, hip2AstrometryRow({ raDeg: 10, pmRaMasyr: 0, pmDeMasyr: 100, pmRaErrorMasyr: 1, pmDeErrorMasyr: 1 })]]);
  const carriedTo = (pmDecMasyr: number, offArcsec = 0): number => (pmDecMasyr * YEARS / 1000 + offArcsec) / 3600;
  const still = (decDeg: number) => stillAt(10, decDeg, 2016);
  const otherMotion = (...pmDecs: number[]) => hipReadings(hip2, new Map(pmDecs.map((pmDecMasyr, i) =>
    [`1-1-${i}`, tycho2Row(`1-1-${i}`, { hip: HIP, pmRaMasyr: 0, pmDecMasyr })])));

  it('names no motionless source where another measured motion lands on its neighbour (HIP 2232)', () => {
    const sources = new Map([['B', still(carriedTo(100, 0.08))], ['A', still(carriedTo(100, -0.26))]]);
    expect(placedSources(sources, otherMotion()).get(HIP)?.sourceId).toBe('B');
    expect(placedSources(sources, otherMotion(89)).has(HIP)).toBe(false);
  });

  it('names no motionless source where another measured motion lands on none (HIP 101150)', () => {
    const sources = new Map([['mid', still(carriedTo(100, 0.08))], ['end', still(carriedTo(100, -0.2))]]);
    expect(placedSources(sources, otherMotion(125)).has(HIP)).toBe(false);
  });

  it('keeps a motionless source every motion names, and needs all of them', () => {
    const sources = new Map([['B', still(carriedTo(100, 0.02))], ['A', still(carriedTo(100, -0.6))]]);
    expect(placedSources(sources, otherMotion(98, 103)).get(HIP)).toMatchObject({ sourceId: 'B' });
    expect(placedSources(sources, otherMotion(98, 76)).has(HIP)).toBe(false);
  });

  it('weighs a neighbour only the other motion brings within reach', () => {
    const sources = new Map([['B', still(carriedTo(100))], ['far', still(carriedTo(100, 1.1))]]);
    expect(placedSources(sources, otherMotion(100)).get(HIP)?.sourceId).toBe('B');
    expect(placedSources(sources, otherMotion(115)).has(HIP)).toBe(false);
  });

  it('asks no other motion about a source with its own', () => {
    const sources = new Map([['B', movingAt(10, carriedTo(100), 2016, [0, 100])]]);
    expect(placedSources(sources, otherMotion(500)).get(HIP)?.sourceId).toBe('B');
  });
});
