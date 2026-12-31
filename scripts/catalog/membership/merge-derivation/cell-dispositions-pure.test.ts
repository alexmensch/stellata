import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { ascending } from '../../../../src/astro-core/order-pure';
import { lfsContentReadable, REPO_ROOT } from '../../../util/paths';
import { isReadable, readArtifact } from '../../../util/sources/source';
import { printedMisfit } from '../../classic-ids/crossed-hd/printed-fit-pure';
import { glieseProperMotion } from '../../gliese-astrometry-pure';
import { lookupGliese } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { SIMBAD_TYC_HD } from '../../simbad/simbad-tyc-hd-source';
import { HIP2 } from '../../sources/hip2-source';
import { TYCHO2 } from '../../tycho2-source';
import { SIMBAD_WDS_XIDS, wdsPrimaryHips } from '../binding/simbad-wds-xids-source';
import { MEMBERSHIP_MANIFEST } from '../membership-manifest-tsv';
import { CellDispositions, parseCellDispositionsTsv } from './cell-dispositions-pure';
import { CELL_DISPOSITIONS } from './cell-dispositions-source';

const FROM = { file: 'cell-dispositions.tsv', hint: 'h' };
const HEADER = 'tyc\tdivergence\tcell\tfrom\tships\tderived\tbasis\tleaves\tonto\tauthority\tprinted\tevidence\n';
const parse = (...rows: string[]) => parseCellDispositionsTsv(HEADER + rows.map((r) => `${r}\n`).join(''), FROM);
const ROW = '1-1-1\tdiffers\thd\ttyc\t10\t11|12\tundecided\t\t\t\t\tequal V';
const DERIVED = '1-1-1\tderived_only\thd\t\t\t11\tissuer_record\t1-1-2\t\thd_magnitude\t8.4\tbrighter';
const UNLINKED = '1-1-1\tunlinked\tgl\t\tGJ 5\t\tother_star\t\t2-2-2\t\t\tmotion';
const LEAVING = { divergence: 'unlinked', tyc: '1-1-1', cell: 'gl', ships: 'GJ 5' } as const;
const LINK = { divergence: 'differs', tyc: '1-1-1', cell: 'hd', from: 'tyc' } as const;
const VALUE = { divergence: 'derived_only', tyc: '1-1-1', cell: 'hd', value: '11' } as const;

describe('parseCellDispositionsTsv', () => {
  it('reads a disposition with the values it was taken over', () => {
    expect(parse(ROW, DERIVED)).toEqual([
      { ...LINK, ships: '10', derived: ['11', '12'], basis: 'undecided', evidence: 'equal V' },
      { ...VALUE, basis: 'issuer_record', move: { leaves: '1-1-2', authority: 'hd_magnitude', printed: '8.4' }, evidence: 'brighter' },
    ]);
  });

  it('refuses a second row for a cell, an unknown basis or cell, and one with no evidence', () => {
    expect(() => parse(ROW, ROW)).toThrow(/duplicate 1-1-1 hd from tyc/);
    expect(() => parse(DERIVED, DERIVED)).toThrow(/duplicate 1-1-1 hd 11 derived only/);
    expect(() => parse(ROW.replace('undecided', 'hunch'))).toThrow(/basis/);
    expect(() => parse(ROW.replace('hd', 'gl'))).toThrow(/cell/);
    expect(() => parse(ROW.replace('equal V', ''))).toThrow(/evidence/);
  });

  it('refuses a value in a column the row\'s kind gives no meaning, and a move that rests on nothing', () => {
    const at = '1-1-1\tderived_only\thd';
    expect(() => parse(`${at}\ttyc\t10\t11\tundecided\t\t\t\t\te`)).toThrow(/states no from, ships/);
    expect(() => parse(`${at}\t\t\t11\tundecided\t1-1-2\t\t\t\te`)).toThrow(/states no leaves/);
    expect(() => parse(`${at}\t\t\t11|12\tundecided\t\t\t\t\te`)).toThrow(/names one value/);
    expect(() => parse(`${at}\t\t\t11\tissuer_record\t\t\thd_magnitude\t8.4\te`)).toThrow(/leaves/);
    expect(() => parse(`${at}\t\t\t11\tissuer_record\t1-1-2\t\thd_magnitude\t\te`)).toThrow(/printed/);
    expect(() => parse(`${at}\t\t\t11\tissuer_record\t1-1-2\t\tsimbad\t8.4\te`)).toThrow(/states no printed/);
  });

  it('reads an unlinked GJ\'s and HIP\'s dispositions, a record with no TYC included', () => {
    expect(parse(UNLINKED, '\tunlinked\thip\t\t77\t\tblend\t\t\t\t\tcombined V')).toEqual([
      { ...LEAVING, basis: 'other_star', onto: '2-2-2', evidence: 'motion' },
      { divergence: 'unlinked', tyc: null, cell: 'hip', ships: '77', basis: 'blend', evidence: 'combined V' },
    ]);
    expect(parse(UNLINKED.replace('2-2-2', ''))).toMatchObject([{ basis: 'other_star', onto: null }]);
  });

  it('refuses an unlinked row a basis its cell cannot rest on, and a landing entry on a value that stands', () => {
    expect(() => parse(UNLINKED.replace('other_star', 'blend'))).toThrow(/basis/);
    expect(() => parse(UNLINKED.replace('other_star', 'undecided'))).toThrow(/basis/);
    expect(() => parse(UNLINKED.replace('other_star', 'issuer_record'))).toThrow(/states no onto/);
    expect(() => parse(UNLINKED.replace('\tgl\t', '\thd\t'))).toThrow(/cell/);
    expect(() => parse(UNLINKED, UNLINKED)).toThrow(/duplicate 1-1-1 gl GJ 5 unlinked/);
    expect(() => parse('1-1-1\tderived_only\thd\t\t\t11\tundecided\t\t2-2-2\t\t\te')).toThrow(/states no onto/);
  });
});

describe('CellDispositions', () => {
  it('settles two links that contradict one cell with different values', () => {
    const dispositions = new CellDispositions(parse(ROW, '1-1-1\tdiffers\thd\thip\t10\t13\tissuer_record\t\t\t\t\tposition'));
    expect(dispositions.basisOfLink(LINK, '10', ['11', '12'])).toBe('undecided');
    expect(dispositions.basisOfLink({ ...LINK, from: 'hip' }, '10', ['13'])).toBe('issuer_record');
  });

  it('settles a derived-only value of one record, and no other value', () => {
    const dispositions = new CellDispositions(parse(DERIVED));
    expect(dispositions.ofValue(VALUE)?.basis).toBe('issuer_record');
    expect(dispositions.ofValue({ ...VALUE, value: '12' })).toBeNull();
  });

  it('fails on a disposition that settled no queued cell', () => {
    const dispositions = new CellDispositions(parse(ROW, DERIVED));
    expect(() => dispositions.requireAllUsed([LINK, VALUE])).not.toThrow();
    expect(() => new CellDispositions(parse(UNLINKED)).requireAllUsed([])).toThrow(/settle no queued cell: 1-1-1 gl GJ 5 unlinked$/);
    expect(() => dispositions.requireAllUsed([VALUE])).toThrow(/settle no queued cell: 1-1-1 hd from tyc$/);
    expect(() => dispositions.requireAllUsed([LINK])).toThrow(/settle no queued cell: 1-1-1 hd 11 derived only$/);
  });
});

describe.skipIf(![TYCHO2.file, SIMBAD_TYC_HD.file, SIMBAD_WDS_XIDS.file].every((f) => lfsContentReadable(resolve(REPO_ROOT, f))))('the committed moves', () => {
  const moves = parseCellDispositionsTsv(readFileSync(resolve(REPO_ROOT, CELL_DISPOSITIONS.file), 'utf-8'), FROM)
    .flatMap((d) => (d.divergence === 'derived_only' && d.basis === 'issuer_record' ? [d] : []));

  it('each number\'s printed value, or SIMBAD\'s bare HD, fits the entry it moves to over the one it leaves', () => {
    const evidence = { tycho2: TYCHO2.read(), wdsPrimaryHips: wdsPrimaryHips() };
    const simbad = SIMBAD_TYC_HD.read();
    const barely = (tyc: string, hd: string): boolean => simbad.get(tyc)?.hdIdents.includes(hd) === true;
    const misfits = moves.flatMap(({ tyc: to, value, move }) => {
      if (move.authority === 'simbad') return barely(to, value) && !barely(move.leaves, value) ? [] : [`${to}: SIMBAD does not name it alone HD ${value}`];
      const misfit = printedMisfit({ authority: move.authority, printed: move.printed, to, off: move.leaves }, evidence);
      return misfit === null ? [] : [`${to}: ${misfit}`];
    });
    expect(misfits).toEqual([]);
    expect(moves).toHaveLength(6);
  });
});

function gjEvidence() {
  const gliese = GLIESE.read();
  const hip2 = HIP2.read().astrometry;
  const tycho2 = TYCHO2.read();
  const manifest = readArtifact(MEMBERSHIP_MANIFEST);
  const hipOn = new Map(manifest.flatMap((r) => (r.tyc === null || r.hip === null ? [] : [[r.tyc, r.hip] as const])));
  const decisions = parseCellDispositionsTsv(readFileSync(resolve(REPO_ROOT, CELL_DISPOSITIONS.file), 'utf-8'), FROM)
    .flatMap((d) => (d.divergence === 'unlinked' && d.cell === 'gl' ? [d] : []));

  /** How far V/70A's motion for the GJ is from HIP2's for the star, mas/yr; null where either prints none. */
  const motionMiss = (gl: string, hip: number | null | undefined): number | null => {
    const printed = glieseProperMotion(lookupGliese(gliese, gl));
    const star = hip === null || hip === undefined ? undefined : hip2.get(hip);
    if (printed === null || star === undefined || star.pmRaMasyr === null || star.pmDeMasyr === null) return null;
    return Math.hypot(printed.pmRaMasyr - star.pmRaMasyr, printed.pmDecMasyr - star.pmDeMasyr);
  };
  const missOn = (gl: string, tyc: string | null): number => motionMiss(gl, tyc === null ? null : hipOn.get(tyc)) ?? NaN;

  /** The misses of the GJs whose star V/70A's own HD column confirms. */
  const confirmed = manifest.flatMap(({ gl, hd, hip }) => {
    if (gl === null || hd === null || lookupGliese(gliese, gl)?.hd !== hd) return [];
    const miss = motionMiss(gl, hip);
    return miss === null ? [] : [miss];
  }).sort(ascending);
  const missExceededByOnePercent = confirmed[Math.floor(0.99 * confirmed.length)];
  return { gliese, tycho2, decisions, missOn, missExceededByOnePercent };
}

describe.skipIf(![GLIESE, HIP2, TYCHO2, MEMBERSHIP_MANIFEST].every(isReadable))('the committed GJ decisions', () => {
  // A skipped suite's body still runs at collection, where the tables may be LFS pointers.
  let evidence: ReturnType<typeof gjEvidence>;
  beforeAll(() => { evidence = gjEvidence(); });

  it('lets a number stand only where the star moves as V/70A prints', () => {
    const { decisions, missOn, missExceededByOnePercent } = evidence;
    const stands = decisions.filter((d) => d.basis === 'issuer_record');
    expect(stands.filter((d) => !(missOn(d.ships, d.tyc) < missExceededByOnePercent)).map((d) => d.ships)).toEqual([]);
    expect(stands).toHaveLength(4);
  });

  it('takes a number off a star, with none to put it on, only where under one confirmed star in a hundred misses by as much', () => {
    const { decisions, missOn, missExceededByOnePercent } = evidence;
    const nowhere = decisions.filter((d) => d.basis === 'other_star' && d.onto === null);
    expect(nowhere.filter((d) => !(missOn(d.ships, d.tyc) > missExceededByOnePercent)).map((d) => d.ships)).toEqual([]);
    expect(nowhere.map((d) => d.ships)).toEqual(['GJ 4103', 'GJ 42991']);
  });

  const SWAPPED = ['GJ 1141B', 'GJ 1141A'];

  it('moves a number onto the star whose motion is the nearer to V/70A\'s', () => {
    const { decisions, missOn } = evidence;
    const moves = decisions.flatMap((d) => (d.basis === 'other_star' && d.onto !== null && !SWAPPED.includes(d.ships) ? [{ ...d, onto: d.onto }] : []));
    expect(moves.filter((d) => !(missOn(d.ships, d.onto) < missOn(d.ships, d.tyc))).map((d) => d.ships)).toEqual([]);
    expect(moves.map((d) => d.ships)).toEqual(['GJ 9793', 'GJ 9342', 'GJ 9433', 'GJ 1017']);
  });

  it('swaps GJ 1141 A and B, which V/70A gives one motion, into the order of their brightness', () => {
    const { decisions, gliese, tycho2 } = evidence;
    const [b, a] = SWAPPED.map((ships) => {
      const d = decisions.find((x) => x.ships === ships);
      const onto = d?.basis === 'other_star' ? d.onto : null;
      return { printed: lookupGliese(gliese, ships)?.vMag ?? NaN, vt: tycho2.get(onto ?? '')?.vtMag ?? NaN };
    });
    expect(a.printed).toBeLessThan(b.printed);
    expect(a.vt).toBeLessThan(b.vt);
  });
});
