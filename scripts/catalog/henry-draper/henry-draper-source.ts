// The Henry Draper catalogue and its first extension (VizieR III/135A): the row schema, its parse, and the declared table. See README.md.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { sourceRowRef, type OneRowRef, type RowKeyed } from '../../util/sources/row-ref-pure';
import { defineSource, type Declared } from '../../util/sources/source';
import { readTable, type TableRow } from '../../util/tsv/table-pure';

export const HENRY_DRAPER_COLUMNS = [
  'hd', 'dm', 'ra_b1900_deg', 'de_b1900_deg', 'ptm', 'q_ptm', 'n_ptm', 'ptg', 'q_ptg', 'n_ptg', 'sp', 'intensity', 'remark',
] as const;

/** What the catalogue prints in place of a magnitude, by the number III/135A codes it as. */
const PRINTED_WORDS: ReadonlyMap<number, 'nebula' | 'variable' | 'nova' | 'cluster'> = new Map([
  [20, 'nebula'], [30, 'variable'], [40, 'nova'], [50, 'cluster'],
]);

const BASES = { '': 'unstated', 0: 'measured', 1: 'inferred' } as const;

const REMARKS = { '': null, D: 'deleted', E: 'plate_edge', G: 'agk1_position', M: 'multiple_images', R: 'printed_remark', '*': 'nebulous' } as const;

export type HdMagnitude =
  /** `inferred`: from the other magnitude and the type, not measured; `unstated` where the table carries no code. `combined`: of more than this entry's star. */
  | { readonly kind: 'magnitude'; readonly mag: number; readonly basis: 'measured' | 'inferred' | 'unstated'; readonly combined: boolean }
  | { readonly kind: 'nebula' | 'variable' | 'nova' | 'cluster' };

export interface HdCatalogueRow {
  readonly hd: number;
  readonly dm: string | null;
  /** Equinox and epoch 1900, printed to 0.1 minute of RA and 1 arcminute of Dec. */
  readonly raB1900Deg: number;
  readonly decB1900Deg: number;
  readonly photovisual: HdMagnitude | null;
  readonly photographic: HdMagnitude | null;
  readonly spectralType: string | null;
  readonly remark: (typeof REMARKS)[keyof typeof REMARKS];
  readonly ref: OneRowRef<number>;
}

type Row = TableRow<(typeof HENRY_DRAPER_COLUMNS)[number]>;

function magnitude(row: Row, band: 'ptm' | 'ptg'): HdMagnitude | null {
  const mag = row.float(band);
  if (mag === null) return null;
  const word = PRINTED_WORDS.get(mag);
  if (word !== undefined) return { kind: word };
  return { kind: 'magnitude', mag, basis: BASES[row.oneOf(`q_${band}`, ['', '0', '1'])], combined: row.oneOf(`n_${band}`, ['', 'C']) === 'C' };
}

export function parseHenryDraperTsv(text: string, from: Declared & RowKeyed<number>): Map<number, HdCatalogueRow> {
  const out = new Map<number, HdCatalogueRow>();
  for (const row of readTable({ ...from, columns: HENRY_DRAPER_COLUMNS }, text)) {
    const hd = row.requiredInt('hd');
    if (out.has(hd)) row.fail(`HD ${hd} has more than one row`);
    out.set(hd, {
      hd,
      dm: row.text('dm'),
      raB1900Deg: row.requiredFloat('ra_b1900_deg'),
      decB1900Deg: row.requiredFloat('de_b1900_deg'),
      photovisual: magnitude(row, 'ptm'),
      photographic: magnitude(row, 'ptg'),
      spectralType: row.text('sp'),
      remark: REMARKS[row.oneOf('remark', ['', 'D', 'E', 'G', 'M', 'R', '*'])],
      ref: sourceRowRef(from, hd),
    });
  }
  return out;
}

export const HENRY_DRAPER = defineSource({
  file: DATA_FILES.henryDraper,
  hint: 'Re-run `pnpm run refresh:henry-draper`.',
  rowKey: { id: 'iii135a', cardinality: 'one', text: (hd: number) => String(hd) },
  parse: (input): Map<number, HdCatalogueRow> => parseHenryDraperTsv(input.text(), HENRY_DRAPER),
});
