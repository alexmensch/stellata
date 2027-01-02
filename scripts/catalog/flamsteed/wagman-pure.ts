// Flamsteed's 1725 catalogue as Wagman 1987 accounts for it: its counts and its missing numbers. See /data/flamsteed/README.md.

import type { Flamsteed } from '../../../src/catalog-format/record/catalog-pure';
import type { Declared } from '../../util/sources/source';
import { applyCellSets, evidenceOf, type CellSet } from '../../util/tsv/cell-corrections-pure';
import { idListCell, readTable } from '../../util/tsv/table-pure';
import type { Bsc5Row } from '../classic-ids/classic-ids-parse';
import { conIndexOf, flamsteedText, parseFlamsteed } from './flamsteed-text-pure';

/** What a number names: `none` where no star is at the place he gave. */
export const FLAMSTEED_OBJECTS = ['star', 'nebula', 'planet', 'nova', 'none'] as const;
export type FlamsteedObject = (typeof FLAMSTEED_OBJECTS)[number];

export interface WagmanRow {
  readonly flamsteed: Flamsteed;
  readonly object: FlamsteedObject;
  readonly hrs: readonly number[];
  readonly hds: readonly number[];
  readonly v: number | null;
  /** The number the star goes by, where he catalogued it twice and this is the other one. */
  readonly secondOf: Flamsteed | null;
}

/** One of his numbers the paper accounts for, its star under every HD. */
export type CataloguedNumber = Omit<WagmanRow, 'hrs' | 'v'>;

export interface FlamsteedCatalogue {
  /** How many stars he numbered, by constellation index. */
  readonly counts: ReadonlyMap<number, number>;
  readonly numbers: readonly CataloguedNumber[];
}

const STAR_COLUMNS = ['con', 'number', 'object', 'hr', 'hd', 'v', 'second_of', 'page'] as const;
const CORRECTION_COLUMNS = ['designation', 'column', 'printed', 'value', 'fault', 'evidence'] as const;
const CORRECTED_CELLS = ['hd'] as const;
type CorrectedCell = (typeof CORRECTED_CELLS)[number];
const LIST_SEPARATOR = '|';

const COUNT_COLUMNS = ['con', 'stars', 'basis'] as const;
/** see /data/flamsteed/README.md#the-counts */
const COUNT_BASES = ['printed', 'remainder'] as const;

export function parseWagmanStars(text: string, from: Declared): WagmanRow[] {
  return [...readTable({ ...from, columns: STAR_COLUMNS, comments: true, exact: true }, text)].map((row) => {
    const con = row.requiredText('con');
    const number = row.requiredInt('number');
    const second = row.text('second_of');
    const object = row.oneOf('object', FLAMSTEED_OBJECTS);
    const hrs = row.idList('hr', LIST_SEPARATOR);
    const hds = row.idList('hd', LIST_SEPARATOR);
    if (object === 'star' && (hrs.length > 0) === (hds.length > 0)) return row.fail('a star is named by an HR or by an HD number, never both or neither');
    return {
      flamsteed: { number, conIndex: conIndexOf(con, `${number} ${con}`) },
      object, hrs, hds,
      v: row.float('v'),
      secondOf: second === null ? null : parseFlamsteed(second) ?? row.fail(`second_of ${second} is no Flamsteed designation`),
    };
  });
}

export function parseWagmanCorrections(text: string, from: Declared): CellSet<CorrectedCell>[] {
  return [...readTable({ ...from, columns: CORRECTION_COLUMNS, comments: true, exact: true }, text)].map((row) => {
    const key = row.requiredText('designation');
    evidenceOf(row, 'evidence', key);
    return { key, cell: row.oneOf('column', CORRECTED_CELLS), was: row.raw('printed'), value: row.raw('value') };
  });
}

export function correctWagmanStars(rows: readonly WagmanRow[], sets: readonly CellSet<CorrectedCell>[], file: string, target: string): WagmanRow[] {
  return applyCellSets(rows, sets, {
    file,
    target,
    keyOf: (row) => flamsteedText(row.flamsteed),
    get: (row) => row.hds.join(LIST_SEPARATOR),
    with: (row, _, value) => ({ ...row, hds: idListCell(value, LIST_SEPARATOR) }),
  });
}

/** The stars he numbered in each constellation, by constellation index. */
export function parseWagmanCounts(text: string, from: Declared): Map<number, number> {
  const counts = new Map<number, number>();
  for (const row of readTable({ ...from, columns: COUNT_COLUMNS, comments: true, exact: true }, text)) {
    const con = row.requiredText('con');
    row.oneOf('basis', COUNT_BASES);
    const conIndex = conIndexOf(con, con);
    if (counts.has(conIndex)) row.fail(`${con} is counted twice`);
    counts.set(conIndex, row.requiredInt('stars'));
  }
  return counts;
}

/** The paper's account with each HR number it prints read as the HD number V/50 pairs it with. */
export function flamsteedCatalogue(rows: readonly WagmanRow[], counts: ReadonlyMap<number, number>, v50: readonly Bsc5Row[]): FlamsteedCatalogue {
  const hdOfHr = new Map(v50.map(({ hr, hd }) => [hr, hd]));
  const numbers = rows.map(({ flamsteed, object, hrs, hds, secondOf }): CataloguedNumber => ({
    flamsteed,
    object,
    secondOf,
    hds: object !== 'star' ? [] : [...hds, ...hrs.map((hr) => {
      const hd = hdOfHr.get(hr) ?? null;
      if (hd === null) throw new Error(`Wagman 1987 names ${flamsteedText(flamsteed)} HR ${hr}, and V/50 gives that entry no HD number`);
      return hd;
    })],
  }));
  return { counts, numbers };
}

/** Every number he gave a star, by the one it goes by: what a complete catalogue ships. */
export function starNumbers({ counts, numbers }: FlamsteedCatalogue): Set<string> {
  const other = new Set(numbers.filter((n) => n.object !== 'star' || n.secondOf !== null).map((n) => flamsteedText(n.flamsteed)));
  return new Set([...counts].flatMap(([conIndex, count]) => (
    Array.from({ length: count }, (_, i) => flamsteedText({ number: i + 1, conIndex })).filter((text) => !other.has(text)))));
}
