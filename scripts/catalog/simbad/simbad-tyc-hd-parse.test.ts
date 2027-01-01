import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeAll, describe, it, expect } from 'vitest';

import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { artifactRows, isReadable, readArtifact } from '../../util/sources/source';
import { BSC5 } from '../classic-ids/bsc5-source';
import { TYC2_HD } from '../classic-ids/tyc2-hd-source';
import { CLASSIC_ID_OVERRIDES } from '../classic-ids/label-merge/classic-id-overrides-source';
import { LABEL_FLIPS } from '../classic-ids/label-merge/label-flips-tsv';
import { overrideKey } from '../classic-ids/label-merge/label-merge-pure';
import { SIMBAD_TYC_HD } from './simbad-tyc-hd-source';
import { MEMBERSHIP_MANIFEST } from '../membership/membership-manifest-tsv';
import {
  hdNumbers,
  parseSimbadTycHdTsv,
  type SimbadTycHdIndex,
} from './simbad-tyc-hd-parse';
import { SIMBAD_SPTYPE } from '../spectral/simbad-sptype-source';
import type { SimbadXids } from '../spectral/spectral-resolve';
import { closePairHdVerdict, iv25HdSets, type ClosePairWitnesses } from './close-pair-hd-pure';

const TYC_HD_FROM = { file: 'simbad_tyc_hd.tsv', hint: 'h' };
const HEADER = ['tyc', 'simbad_oid', 'simbad_main_id', 'hd'].join('\t');

function tsv(...rows: string[][]): string {
  return [HEADER, ...rows.map((r) => r.join('\t'))].join('\n') + '\n';
}

describe('parseSimbadTycHdTsv', () => {
  it('indexes on the full TYC', () => {
    const index = parseSimbadTycHdTsv(tsv(
      ['7570-1585-1', '7426150', '* f Eri A', '24072'],
      ['7570-1586-1', '687096', '* f Eri B', '24071'],
    ), TYC_HD_FROM);
    expect([...index.keys()]).toEqual(['7570-1585-1', '7570-1586-1']);
    expect(index.get('7570-1585-1')).toEqual({
      hdIdents: ['24072'], simbadOid: 7426150, mainId: '* f Eri A',
    });
  });

  it('keeps every HD a Tycho entry carries, in file order', () => {
    const row = parseSimbadTycHdTsv(
      tsv(['1-1-1', '9', '', '12447|12448']), TYC_HD_FROM,
    ).get('1-1-1')!;
    expect(row).toMatchObject({ hdIdents: ['12447', '12448'] });
  });

  it('preserves a component letter on the ident', () => {
    const row = parseSimbadTycHdTsv(
      tsv(['1-1-1', '9', '', '24071B']), TYC_HD_FROM,
    ).get('1-1-1')!;
    expect(row).toMatchObject({ hdIdents: ['24071B'] });
  });

  it('reads a blank main_id as null', () => {
    expect(parseSimbadTycHdTsv(tsv(['1-1-1', '9', '', '1']), TYC_HD_FROM).get('1-1-1')).toMatchObject({ mainId: null });
  });

  it('tells an entry SIMBAD gives no HD from one it was never asked about', () => {
    const index = parseSimbadTycHdTsv(tsv(['3-3-3', '', '', ''], ['4-4-4', '9', 'x', '1']), TYC_HD_FROM);
    expect(index.get('3-3-3')).toBe('no-hd');
    expect(index.has('5-5-5')).toBe(false);
  });

  it('fails on a row missing its key, or carrying an object or an HD without the other', () => {
    for (const row of [['', '9', 'x', '1'], ['2-2-2', '', 'x', '1'], ['3-3-3', '9', 'x', '']]) {
      expect(() => parseSimbadTycHdTsv(tsv(row), TYC_HD_FROM)).toThrow();
    }
  });

  it('hard-fails on a header missing a column, so a truncated pull cannot read as empty', () => {
    expect(() => parseSimbadTycHdTsv('tyc\tsimbad_oid\n1-1-1\t9\n', TYC_HD_FROM)).toThrow();
  });
});

describe('hdNumbers', () => {
  it('drops the component letter', () => {
    expect(hdNumbers({ hdIdents: ['24071B'], simbadOid: 1, mainId: null }))
      .toEqual([24071]);
  });

  it('deduplicates the bare and lettered forms of one number', () => {
    expect(hdNumbers({
      hdIdents: ['24071', '24071B'], simbadOid: 1, mainId: null,
    })).toEqual([24071]);
  });

  it('keeps two genuinely different numbers in first-seen order', () => {
    expect(hdNumbers({
      hdIdents: ['12448', '12447'], simbadOid: 1, mainId: null,
    })).toEqual([12448, 12447]);
  });

  it('contributes nothing for a suffix with no leading integer', () => {
    expect(hdNumbers({ hdIdents: ['A', ''], simbadOid: 1, mainId: null }))
      .toEqual([]);
  });
});

const AT = (f: string): string => resolve(REPO_ROOT, f);
const SRC_SIMBAD_TYC_HD = AT(SIMBAD_TYC_HD.file);
const SRC_TYC2_HD = AT(TYC2_HD.file);
const SRC_MANIFEST = AT(MEMBERSHIP_MANIFEST.file);
const ADJUDICATION_INPUTS = [SRC_SIMBAD_TYC_HD, SRC_TYC2_HD, SRC_MANIFEST];

// Pins README.md#what-the-tyc--hd-pull-adjudicates. The figures are the
// pull's whole justification, so they are asserted rather than narrated: a
// re-pull that moves one fails here instead of ageing that prose.
describe.skipIf(!ADJUDICATION_INPUTS.every(lfsContentReadable))(
  'adjudication over the committed tables',
  () => {
    // Read in beforeAll, never at collection: a skipped suite still evaluates
    // its body, so a pointer stub on a checkout without `git lfs pull` would
    // throw here rather than skip.
    let simbad: SimbadTycHdIndex;
    let counts: Record<string, number>;

    beforeAll(() => {
      // IV/25 gives an `n_hd=2` entry ONE ROW PER HD, so the authority for a
      // TYC is the SET of its rows. Keying single-valued drops one and reads
      // SIMBAD's agreement with the other as a dissent — 7 phantom rows.
      const ivRows = TYC2_HD.read();
      const iv = iv25HdSets(ivRows);
      const inconsistent = new Set(ivRows.filter((r) => r.nHd !== 1 || r.nTyc !== 1).map((r) => r.tyc));
      simbad = SIMBAD_TYC_HD.read();

      counts = {
        bothCells: 0, answered: 0, silent: 0, unasked: 0,
        dissent: 0, dissentInconsistent: 0, faithful: 0, vindicating: 0,
        bothAgainst: 0,
      };
      for (const { tyc, hd: shipped } of MEMBERSHIP_MANIFEST.rows(readFileSync(SRC_MANIFEST, 'utf-8'))) {
        if (tyc === null || shipped === null) continue;
        counts.bothCells += 1;
        const answer = simbad.get(tyc);
        if (answer === undefined) { counts.unasked += 1; continue; }
        if (answer === 'no-hd') { counts.silent += 1; continue; }
        counts.answered += 1;
        const printed = iv.get(tyc);
        if (printed === undefined) continue;
        const stated = hdNumbers(answer);
        if (!stated.some((hd) => printed.has(hd))) {
          counts.dissent += 1;
          if (inconsistent.has(tyc)) counts.dissentInconsistent += 1;
          else if (stated.includes(shipped)) counts.vindicating += 1;
          else if (printed.has(shipped)) counts.faithful += 1;
        } else if (!stated.includes(shipped) && !printed.has(shipped)) {
          counts.bothAgainst += 1;
        }
      }
    });

    it('answers for the stated share of the rows carrying both cells', () => {
      expect(counts.bothCells).toBe(353378);
      expect(counts.answered).toBe(331777);
      expect(counts.silent).toBe(21600);
      expect(counts.unasked).toBe(1);
    });

    it('finds 200 dissents, every one on an internally consistent IV/25 entry', () => {
      expect(counts.dissent).toBe(200);
      expect(counts.dissentInconsistent).toBe(0);
    });

    it('splits them 195 manifest-faithful / 5 vindicating the manifest', () => {
      expect(counts.faithful).toBe(195);
      expect(counts.vindicating).toBe(5);
      expect(counts.faithful + counts.vindicating).toBe(counts.dissent);
    });

    // README.md#which-witness-decides-a-close-pairs-hd: the held move.
    it('finds 1 row both witnesses contradict', () => {
      expect(counts.bothAgainst).toBe(1);
    });

    it('reproduces the two dissents measured by hand against live SIMBAD', () => {
      expect(hdNumbers(simbad.get('1066-3553-1')!)).toEqual([187260]);
      expect(hdNumbers(simbad.get('2772-917-1')!)).toEqual([224636]);
    });
  },
);

const SRC_SIMBAD_SPTYPE = AT(SIMBAD_SPTYPE.file);
const objectOf = (xids: ReadonlyMap<string, SimbadXids>) => (s: string) => xids.get(s)?.oid;
const readWitnesses = (): ClosePairWitnesses => {
  const iv = iv25HdSets(TYC2_HD.read());
  return {
    iv25Hds: (tyc) => iv.get(tyc),
    simbadTycHd: SIMBAD_TYC_HD.read(),
    simbadObjectOf: objectOf(SIMBAD_SPTYPE.read().xids),
  };
};

const SPLIT_INPUTS = [...ADJUDICATION_INPUTS, SRC_SIMBAD_SPTYPE];

/** The records the rule would move but a hold in classic_id_overrides.tsv keeps:
 *  README.md#which-witness-decides-a-close-pairs-hd. */
const HELD_MOVES = ['8568-3121-1'];

/** see README.md#which-witness-decides-a-close-pairs-hd */
const FOUR_WITNESS_REFUSE: string[] = [];

/** Rows with no SIMBAD object for the record's own source: the fourth witness
 *  is silent and the rule leaves them alone. */
const FOUR_WITNESS_SILENT: string[] = [];

/** Rows whose TYC witnesses share several HDs, none of them the shipped one. */
const FOUR_WITNESS_AMBIGUOUS: string[] = [];

describe.skipIf(!SPLIT_INPUTS.every(lfsContentReadable))('the four-witness split', () => {
  let move: string[];
  let refuse: string[];
  let silent: string[];
  let ambiguous: string[];
  let held: string[];

  beforeAll(() => {
    const w = readWitnesses();

    // Keyed on the TYC, not the source: a mutual swap is two rows.
    move = [];
    refuse = [];
    silent = [];
    ambiguous = [];
    held = [];
    const overrides = CLASSIC_ID_OVERRIDES.read();
    for (const row of MEMBERSHIP_MANIFEST.rows(readFileSync(SPLIT_INPUTS[2], 'utf-8'))) {
      if (row.tyc === null || row.hd === null) continue;
      if (row.gaiaSourceId !== null && overrides.get(overrideKey(row.gaiaSourceId, 'hd')) === null) held.push(row.tyc);
      const { kind } = closePairHdVerdict(row, w);
      if (kind === 'move') move.push(row.tyc);
      else if (kind === 'refuse') refuse.push(row.tyc);
      else if (kind === 'source-silent') silent.push(row.tyc);
      else if (kind === 'ambiguous') ambiguous.push(row.tyc);
    }
    for (const list of [move, refuse, silent, ambiguous, held]) list.sort();
  });

  it('leaves no contested row but the held moves, and no hold the rule would not move', () => {
    expect(move).toEqual(HELD_MOVES);
    expect(held).toEqual(HELD_MOVES);
    expect(refuse).toEqual(FOUR_WITNESS_REFUSE);
    expect(silent).toEqual(FOUR_WITNESS_SILENT);
    expect(ambiguous).toEqual(FOUR_WITNESS_AMBIGUOUS);
  });

  // see README.md#which-witness-decides-a-close-pairs-hd
  it('leaves ε Bootis uncontested, on Izar\'s own entry', () => {
    expect([...move, ...refuse, ...silent]).not.toContain('2019-1250-1');
    expect([...move, ...refuse, ...silent]).not.toContain('2019-1251-1');
  });
});

describe.skipIf(!isReadable(LABEL_FLIPS) || !isReadable(BSC5) || !SPLIT_INPUTS.every(lfsContentReadable))('the records the rule moves', () => {
  it('ship an HD the TYC witnesses back, with the HR V/50 pairs with it', () => {
    const moved = new Map(readArtifact(LABEL_FLIPS)
      .filter((f) => f.disposition === 'close-pair' && f.field === 'hd').map((f) => [f.sourceId, Number(f.applied)]));
    const hrOf = new Map(BSC5.read().map((r) => [r.hd, r.hr]));
    const w = readWitnesses();
    const shipped = [...artifactRows(MEMBERSHIP_MANIFEST)].filter((r) => r.gaiaSourceId !== null && moved.has(r.gaiaSourceId));
    expect(shipped).toHaveLength(moved.size);
    for (const row of shipped) {
      expect(row.hd, row.tyc!).toBe(moved.get(row.gaiaSourceId!));
      expect(row.hr, row.tyc!).toBe(hrOf.get(row.hd!) ?? null);
      expect(closePairHdVerdict(row, w), row.tyc!).toEqual({ kind: 'uncontested' });
    }
  });
});
