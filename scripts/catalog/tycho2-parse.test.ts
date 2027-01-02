import { describe, it, expect } from 'vitest';
import { tycho2Position } from './measured-position/source-positions-pure';

import {
  TYCHO2_ICRS_EPOCH, parseTycho2Tsvs, tycho2Key,
} from './tycho2-parse';
import { TYCHO2 } from './tycho2-source';

const MAIN_HEADER = [
  'tyc1', 'tyc2', 'tyc3', 'pflag', 'ra_mdeg', 'de_mdeg', 'ep_ra', 'ep_de',
  'pm_ra', 'pm_de', 'e_pm_ra', 'e_pm_de', 'ra_icrs', 'de_icrs',
  'ep_ra_icrs_since_1990', 'ep_de_icrs_since_1990', 'bt_mag', 'e_bt_mag', 'vt_mag', 'e_vt_mag', 'prox', 'hip',
].join('\t');

const SUPPL_HEADER = [
  'tyc1', 'tyc2', 'tyc3', 'flag', 'ra_icrs', 'de_icrs', 'pm_ra', 'pm_de',
  'e_pm_ra', 'e_pm_de', 'bt_mag', 'e_bt_mag', 'vt_mag', 'e_vt_mag',
  'prox', 'hip',
].join('\t');

interface MainCells {
  tyc?: [string, string, string];
  pflag?: string;
  mean?: [string, string, string, string];   // ra, de, ep_ra, ep_de
  pm?: [string, string];
  icrs?: [string, string];
  icrsEpochs?: [string, string];             // years after 1990: ra, de
  photometry?: [string, string];             // bt, vt
  prox?: string;
  hip?: string;
}

function mainRow(c: MainCells = {}): string {
  const [t1, t2, t3] = c.tyc ?? ['1', '1', '1'];
  const [ra, de, epRa, epDe] = c.mean ?? ['33.5', '12.25', '1991.07', '1991.00'];
  const [pmRa, pmDe] = c.pm ?? ['10', '-10'];
  const [raI, deI] = c.icrs ?? ['33.6', '12.3'];
  const [epRaI, epDeI] = c.icrsEpochs ?? ['1.71', '1.65'];
  const [bt, vt] = c.photometry ?? ['9.5', '8.9'];
  return [t1, t2, t3, c.pflag ?? '', ra, de, epRa, epDe,
    pmRa, pmDe, '1', '1', raI, deI, epRaI, epDeI, bt, '0.01', vt, '0.02', c.prox ?? '', c.hip ?? ''].join('\t');
}

function supplRow(
  tyc: [string, string, string], flag = 'H', pm = ['5', '-5'], hip = '',
): string {
  return [...tyc, flag, '40.0', '20.0', pm[0], pm[1], '1', '1',
    '10.5', '0.01', '10.0', '0.01', '', hip].join('\t');
}

const FROM = { file: 'fixture.tsv', hint: 'h' };
const main = (...rows: string[]) => ({ text: [MAIN_HEADER, ...rows].join('\n'), from: FROM });
const suppl = (...rows: string[]) => ({ text: [SUPPL_HEADER, ...rows].join('\n'), from: FROM });

describe('parseTycho2Tsvs', () => {
  // ep_ra / ep_de sit in the fixture at 1991.07 / 1991.00 precisely so this
  // asserts they are NOT read as the position's epoch: they date the
  // observations, and the mean position they produced is stated at J2000.
  it('states the mean position at J2000, not at the observation epochs', () => {
    const index = parseTycho2Tsvs(main(mainRow()), suppl(), TYCHO2);
    const r = index.get('1-1-1')!;
    expect(r.mean).toEqual({ raDeg: 33.5, decDeg: 12.25 });
    expect(tycho2Position(r).position).toMatchObject({ raDeg: 33.5, decDeg: 12.25, epoch: { ra: 2000, dec: 2000 }, motion: { pmRaMasyr: 10 } });
    expect(r.btMag).toBe(9.5);
    expect(r.vtMag).toBe(8.9);
    expect([r.btMagError, r.vtMagError]).toEqual([0.01, 0.02]);
  });

  it('reads prox as tenths of an arcsecond, 999 and blank as no near entry', () => {
    const near = (prox: string) => parseTycho2Tsvs(main(mainRow({ prox })), suppl(), TYCHO2).get('1-1-1')!.nearestEntryArcsec;
    expect([near('14'), near('999'), near('')]).toEqual([1.4, null, null]);
  });

  // pflag='X' rows carry no mean solution at all — ra_mdeg, ep_ra, pm_ra and
  // their Dec siblings are empty, and the observed cell is the only position
  // the row has, each coordinate at the epoch it was measured at.
  it('falls a mean-solution-less row back to its observed cell at that cell\'s own epochs', () => {
    const index = parseTycho2Tsvs(
      main(mainRow({ pflag: 'X', mean: ['', '', '', ''], pm: ['', ''] })),
      suppl(), TYCHO2,
    );
    const r = index.get('1-1-1')!;
    expect(r.mean).toBeNull();
    expect(tycho2Position(r)).toEqual({
      solution: 'observed', position: { raDeg: 33.6, decDeg: 12.3, epoch: { ra: 1991.71, dec: 1991.65 }, motion: null },
    });
    expect(r.isPhotocentre).toBe(false);
  });

  // A row is taken to have a mean solution on its position cells alone. The
  // epoch columns no longer gate that, because nothing reads their values.
  it('prefers the mean position without consulting the epoch columns', () => {
    const index = parseTycho2Tsvs(
      main(mainRow({ mean: ['33.5', '12.25', '', ''] })),
      suppl(), TYCHO2,
    );
    const r = index.get('1-1-1')!;
    expect(r.mean).toEqual({ raDeg: 33.5, decDeg: 12.25 });
  });

  it('reads the supplement only where the main table has no row', () => {
    const index = parseTycho2Tsvs(
      main(mainRow({ tyc: ['1', '1', '1'] })),
      suppl(supplRow(['1', '1', '1']), supplRow(['2', '2', '1'])), TYCHO2,
    );
    // The main row wins the shared identifier: it has a mean solution and a PM
    // where 1,404 supplement rows carry no PM at all.
    expect(index.get('1-1-1')!.mean?.raDeg).toBe(33.5);
    // The supplement-only identifier still lands.
    const s = index.get('2-2-1')!;
    expect(s.mean).toBeNull();
    expect(s.observed).toMatchObject({ raDeg: 40.0, raEpoch: TYCHO2_ICRS_EPOCH });
    expect(s.pmRaMasyr).toBe(5);
  });

  it("keeps a supplement row's absent PM null", () => {
    const index = parseTycho2Tsvs(
      main(), suppl(supplRow(['3', '3', '1'], 'T', ['', ''])), TYCHO2,
    );
    const r = index.get('3-3-1')!;
    expect(r.pmRaMasyr).toBeNull();
    expect(r.pmDecMasyr).toBeNull();
    expect(r.isPhotocentre).toBe(false);
  });

  // pflag='P' means the mean solution is the light-centre of a double
  // Tycho-2 never split, so both cascades reading the row need to know.
  it("marks a pflag='P' mean solution as a photocentre", () => {
    const index = parseTycho2Tsvs(main(mainRow({ pflag: 'P' })), suppl(), TYCHO2);
    const r = index.get('1-1-1')!;
    expect(r.isPhotocentre).toBe(true);
    expect(tycho2Position(r).solution).toBe('photocentre');
  });

  it('refuses a supplement row with no observed cell', () => {
    const blank = supplRow(['2', '2', '1']).split('\t').map((c, i) => (i === 4 || i === 5 ? '' : c)).join('\t');
    expect(() => parseTycho2Tsvs(main(), suppl(blank), TYCHO2)).toThrow(/no observed position/);
  });

  it('refuses a main row missing either observed epoch', () => {
    for (const icrsEpochs of [['', '1.65'], ['1.71', '']] as const) {
      expect(() => parseTycho2Tsvs(main(mainRow({ icrsEpochs: [...icrsEpochs] })), suppl(), TYCHO2))
        .toThrow(/no observed (RA|Dec) epoch/);
    }
  });

  it('refuses a main row with no observed cell, mean solution or not', () => {
    for (const mean of [['', '', '', ''], ['33.5', '12.25', '', '']] as const) {
      expect(() => parseTycho2Tsvs(
        main(mainRow({ mean: [...mean], icrs: ['', ''] })), suppl(), TYCHO2,
      )).toThrow(/no observed position/);
    }
  });

  it("keeps a photocentre's observed cell beside its blended mean position", () => {
    const index = parseTycho2Tsvs(main(mainRow({ pflag: 'P' })), suppl(), TYCHO2);
    const r = index.get('1-1-1')!;
    expect(r.mean?.raDeg).toBe(33.5);
    expect(r.observed).toEqual({ raDeg: 33.6, decDeg: 12.3, raEpoch: 1991.71, decEpoch: 1991.65 });
  });

  it("states a supplement row's observed cell as its position", () => {
    const r = parseTycho2Tsvs(main(), suppl(supplRow(['2', '2', '1'])), TYCHO2).get('2-2-1')!;
    expect(r.observed).toEqual({ raDeg: 40.0, decDeg: 20.0, raEpoch: TYCHO2_ICRS_EPOCH, decEpoch: TYCHO2_ICRS_EPOCH });
  });

  it("carries Tycho-2's own hip cross-index off both tables", () => {
    const index = parseTycho2Tsvs(
      main(mainRow({ hip: '10' }), mainRow({ tyc: ['1', '2', '1'] })),
      suppl(supplRow(['2', '1', '1'], 'H', ['5', '-5'], '20')), TYCHO2,
    );
    expect(index.get('1-1-1')?.hip).toBe(10);
    expect(index.get('1-2-1')?.hip).toBeNull();
    expect(index.get('2-1-1')?.hip).toBe(20);
  });

  it('composes the unpadded key the spine tyc column carries', () => {
    expect(tycho2Key('3694', '2544', '1')).toBe('3694-2544-1');
    expect(tycho2Key(' 3694 ', '2544', '1')).toBe('3694-2544-1');
  });
});
