// The errata each corrections file states, one function per file shape. See README.md#the-feeds.

import type { CuratedCoincidence } from '../../binaries/load/coincident/coincident-companions-pure';
import type { Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import type { CrossIndexCorrection, CrossIndexRow, Tyc2HdRow } from '../classic-ids/classic-ids-parse';
import type { Tyc2HdCorrection } from '../classic-ids/crossed-hd/crossed-hd-pure';
import type { FlamsteedSource } from '../flamsteed/flamsteed-pure';
import type { FlamsteedRefusalRow } from '../flamsteed/flamsteed-refusals-pure';
import { iv25HdSets } from '../simbad/close-pair-hd-pure';
import { hdNumbers, type SimbadTycHdIndex } from '../simbad/simbad-tyc-hd-parse';
import { defaultError, parseErratumId, parseFault, parseReading, type CatalogueKey, type CellAtFault, type Erratum } from './erratum-pure';

type Statement = Pick<Erratum, 'printed' | 'corrected' | 'evidence' | 'statedIn'>;

const erratum = (cell: CellAtFault, statement: Statement): Erratum => ({ ...cell, error: defaultError(cell), ...statement });

/** A cell spreadsheet-quoted in its file, as its author wrote it. */
const unquoted = (cell: string): string => (/^".*"$/.test(cell) ? cell.slice(1, -1).replaceAll('""', '"') : cell);

export interface FaultTable<C extends string> {
  /** What `states` reads. */
  readonly columns?: readonly C[];
  /** The column holding the row's reason. */
  readonly evidence: string;
  /** What the row restates of the cell at fault; omitted where the file's rows restate nothing. */
  readonly states?: (cells: Readonly<Record<C, string>>) => Pick<Erratum, 'printed' | 'corrected'>;
}

/** A file whose rows are not all source errors: each says which cell is at fault. */
export function faultErrata<C extends string>(text: string, from: Declared, table: FaultTable<C>): Erratum[] {
  const columns = [...(table.columns ?? []), table.evidence, 'fault'];
  return [...readTable({ file: from.file, hint: from.hint, columns, comments: true }, text)].flatMap((row) => {
    const cells = row.cells() as Readonly<Record<C | 'fault', string>>;
    let faults: CellAtFault[];
    try {
      faults = parseFault(cells.fault);
    } catch (e) {
      return row.fail((e as Error).message);
    }
    if (faults.length === 0) return [];
    const evidence = unquoted(row.requiredText(table.evidence));
    const states = table.states?.(cells) ?? { printed: null, corrected: null };
    return faults.map((cell) => erratum(cell, { ...states, evidence, statedIn: from.file }));
  });
}

/** A file of `printed` → `value` cells of one catalogue: every row is a source error. */
export function cellErrata(
  text: string, from: Declared, catalogue: CatalogueKey, key: { readonly column: string; readonly prefix: string },
): Erratum[] {
  const columns = [key.column, 'column', 'printed', 'value', 'evidence'];
  return [...readTable({ file: from.file, hint: from.hint, columns, comments: true }, text)].map((row) => erratum(
    parseErratumId(`${catalogue}/${key.prefix} ${row.requiredText(key.column)}/${row.requiredText('column')}`),
    { printed: parseReading(row.raw('printed')), corrected: parseReading(row.raw('value')), evidence: row.requiredText('evidence'), statedIn: from.file },
  ));
}

const MSC_COLUMNS = ['wds_id', 'syst', 'per', 'printed_k1_kms', 'printed_k2_kms', 'k1_kms', 'k2_kms', 'evidence'] as const;

export function mscErrata(text: string, from: Declared): Erratum[] {
  return [...readTable({ file: from.file, hint: from.hint, columns: MSC_COLUMNS, comments: true }, text)].map((row) => {
    const c = row.cells();
    return erratum(
      { catalogue: 'msc', object: `WDS ${c.wds_id} ${c.syst} P=${c.per}`, column: 'K1,K2' },
      { printed: [c.printed_k1_kms, c.printed_k2_kms], corrected: [c.k1_kms, c.k2_kms], evidence: c.evidence, statedIn: from.file },
    );
  });
}

const designationOf = ({ bayer, flamsteed, cst }: CrossIndexRow): string => [flamsteed, bayer, cst].filter((p) => p !== null).join(' ');

export function crossIndexErrata(
  printed: readonly CrossIndexRow[], corrections: readonly CrossIndexCorrection[], statedIn: string,
): Erratum[] {
  return corrections.map(({ hd, belongsTo, evidence }) => erratum(
    { catalogue: 'iv27a', object: `HD ${hd}`, column: 'Designation' },
    {
      printed: printed.filter((r) => r.hd === hd).map(designationOf),
      corrected: [],
      evidence: `The designation is HD ${belongsTo}'s. ${evidence}`,
      statedIn,
    },
  ));
}

type Authority = Tyc2HdCorrection['authority'];

/** Why the HD is the entry's, by who settles it; null where that proves no error: SIMBAD disagreeing is no evidence, and a pair's number stands on either entry by convention. */
const TYC2_HD_EVIDENCE: Record<Authority, ((c: Tyc2HdCorrection) => string) | null> = {
  bsc5_wgsn: () => "V/50 pairs the number with the HR the IAU list gives this entry's HIP",
  hd_magnitude: (c) => `the HD catalogue prints V ${c.printed} for the number, which fits this entry of the pair`,
  v50_colour: (c) => `V/50 prints B-V ${c.printed} for the number, which fits this entry of the pair`,
  hd_spectral_type: (c) => `the HD catalogue types the number ${c.printed}, which fits this entry of the pair`,
  v70a_position: (c) => `V/70A prints the number for ${c.printed}, whose own position is this entry's`,
  hd_extension_remark: (c) => `the HD extension charts' own remark on the number is that it is probably ${c.printed}, which the GCVS puts on this entry's HIP`,
  simbad: null,
  hd_combined_light: null,
  hd_extension: null,
};

/** An `add` fills what IV/25 leaves out; what another catalogue prints for the star is observed.tsv's. */
export function tyc2HdErrata(
  corrections: readonly Tyc2HdCorrection[],
  { iv25, simbad }: { readonly iv25: readonly Tyc2HdRow[]; readonly simbad: SimbadTycHdIndex },
  statedIn: string,
): Erratum[] {
  const iv25Hds = iv25HdSets(iv25);
  const printedIn = (tyc: string): (readonly ['iv25' | 'simbad', readonly number[]])[] => {
    const row = simbad.get(tyc);
    return [['iv25', [...(iv25Hds.get(tyc) ?? [])]], ['simbad', row === undefined ? [] : hdNumbers(row)]];
  };
  return corrections.flatMap((c) => {
    const why = TYC2_HD_EVIDENCE[c.authority];
    if (why === null || c.op === 'add') return [];
    const evidence = `HD ${c.hd} is TYC ${c.tyc}'s: ${why(c)}.`;
    if (c.op === 'rekey') {
      return [erratum(
        { catalogue: 'iv25', object: `TYC ${c.printedOn}`, column: 'HD' },
        { printed: [String(c.hd)], corrected: [], evidence, statedIn },
      )];
    }
    return printedIn(c.tyc)
      .filter(([, hds]) => hds.length > 0 && !hds.includes(c.hd))
      .map(([catalogue, hds]) => erratum(
        { catalogue, object: `TYC ${c.tyc}`, column: 'HD' },
        { printed: hds.map(String), corrected: [String(c.hd)], evidence, statedIn },
      ));
  });
}

/** Wagman's account is the first source, so no better one puts its number elsewhere. */
const FLAMSTEED_CATALOGUE: Record<Exclude<FlamsteedSource, 'wagman'>, 'wgsn' | 'iv27a' | 'simbad'> = {
  wgsn: 'wgsn', iv27a: 'iv27a', simbad: 'simbad',
};

/** A refused number that a better source puts on another star; the other refusals name no wrong source. */
export function flamsteedErrata(refusals: readonly FlamsteedRefusalRow[], statedIn: string): Erratum[] {
  return refusals.flatMap(({ source, reason, hd, hip, designation, evidence }) => {
    if (reason !== 'another_star') return [];
    if (source === 'wagman') throw new Error(`${statedIn} refuses ${designation} of Wagman 1987, which no source outranks`);
    const object = hd === '' ? `HIP ${hip}` : `HD ${hd}`;
    return [{
      catalogue: FLAMSTEED_CATALOGUE[source], object, column: 'Designation',
      error: designation, printed: [designation], corrected: null, evidence, statedIn,
    }];
  });
}

export function coincidentErrata(verdicts: readonly CuratedCoincidence[], statedIn: string): Erratum[] {
  return verdicts.filter((c) => c.verdict === 'one-star').map(({ wdsId, first: { components: first }, second: { components: second }, magnitudesFrom, reason }) => erratum(
    { catalogue: 'wds', object: `${wdsId} ${first} ${second}`, column: 'pair' },
    {
      printed: [first, second],
      corrected: null,
      evidence: `${first} and ${second} list one star twice; ${magnitudesFrom === 'first' ? first : second} has the magnitudes that fit it. ${reason}`,
      statedIn,
    },
  ));
}

const OBSERVED_COLUMNS = ['id', 'error', 'printed', 'corrected', 'evidence'] as const;

/** The hand-kept errors no corrections file holds. */
export function observedErrata(text: string, from: Declared): Erratum[] {
  return [...readTable({ ...from, columns: OBSERVED_COLUMNS, comments: true, exact: true }, text)].map((row) => {
    const cell = parseErratumId(row.requiredText('id'));
    return {
      ...cell,
      error: row.text('error') ?? defaultError(cell),
      printed: parseReading(row.requiredText('printed')),
      corrected: parseReading(row.requiredText('corrected')),
      evidence: row.requiredText('evidence'),
      statedIn: from.file,
    };
  });
}
