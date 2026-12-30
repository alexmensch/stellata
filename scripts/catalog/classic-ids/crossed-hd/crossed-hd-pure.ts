// The HD each settled entry of a Tycho-2 pair carries, applied to IV/25 and to SIMBAD's TYC → HD pull. See README.md#crossed-hd-numbers.

import type { Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import { ascending } from '../../../../src/astro-core/order-pure';
import { hdNumbers, type SimbadTycHdRow } from '../../simbad/simbad-tyc-hd-parse';
import { iv25HdSets } from '../../simbad/close-pair-hd-pure';
import type { Tyc2HdRow } from '../classic-ids-parse';

/** Who settles a Tycho-2 entry's HD. Meanings: README.md#crossed-hd-numbers. */
export const TYC_HD_AUTHORITIES = [
  'simbad', 'bsc5_wgsn', 'hd_magnitude', 'v50_colour', 'hd_spectral_type', 'hd_combined_light', 'hd_extension',
] as const;
export type TycHdAuthority = (typeof TYC_HD_AUTHORITIES)[number];
/** The authorities that rest on a value the issuing catalogue prints for the number, stated in `printed`. */
const PRINTED_AUTHORITIES: readonly TycHdAuthority[] = ['hd_magnitude', 'v50_colour', 'hd_spectral_type', 'hd_combined_light', 'hd_extension'];

/** One curated statement of the HD a Tycho-2 entry carries. See README.md#crossed-hd-numbers. */
export interface Tyc2HdCorrection {
  tyc: string;
  hd: number;
  /** The entry IV/25 prints the number on, which carries none once it leaves; null where the row exchanges or adds. */
  printedOn: string | null;
  authority: TycHdAuthority;
  printed: string | null;
}

export function parseTyc2HdCorrectionsTsv(text: string, from: Declared): Tyc2HdCorrection[] {
  const out: Tyc2HdCorrection[] = [];
  const seen = new Set<string>();
  for (const row of readTable({ ...from, columns: ['tyc', 'hd', 'printed_on', 'authority', 'printed'] as const, comments: true }, text)) {
    const tyc = row.requiredText('tyc');
    if (seen.has(tyc)) row.fail(`states TYC ${tyc}'s HD twice`);
    seen.add(tyc);
    const authority = row.oneOf('authority', TYC_HD_AUTHORITIES);
    const printed = row.text('printed');
    if (PRINTED_AUTHORITIES.includes(authority) !== (printed !== null)) {
      row.fail(`TYC ${tyc}: ${authority} ${printed === null ? 'states no printed value' : 'rests on no printed value'}`);
    }
    out.push({ tyc, hd: row.int('hd') ?? row.fail('no hd'), printedOn: row.text('printed_on'), authority, printed });
  }
  return out;
}

/** The HD each corrected entry takes in one catalogue, keyed on its TYC: only entries where that catalogue prints another.
 *  see README.md#crossed-hd-numbers */
export function plannedTycHdReplacements(
  corrections: readonly Tyc2HdCorrection[],
  printedOf: (tyc: string) => readonly number[],
  catalogue: string,
  from: Declared,
): Map<string, number> {
  const out = new Map<string, number>();
  const printedHds: number[] = [];
  for (const c of corrections) {
    if (c.printedOn !== null) continue;
    const printed = printedOf(c.tyc);
    if (printed.length === 0 || printed.includes(c.hd)) continue;
    if (printed.length > 1) {
      throw new Error(`${from.file} gives TYC ${c.tyc} HD ${c.hd}, but ${catalogue} prints ${printed.join(', ')} for it, and the file cannot choose among several: settle the entry another way.`);
    }
    printedHds.push(printed[0]);
    out.set(c.tyc, c.hd);
  }
  const sorted = (hds: number[]): string => [...hds].sort(ascending).join(',');
  if (sorted(printedHds) !== sorted([...out.values()])) {
    throw new Error(
      `${from.file} re-points ${catalogue}'s HDs ${sorted(printedHds)} to ${sorted([...out.values()])}: a correction exchanges ` +
        `HD numbers between ${catalogue}'s own rows and cannot mint or drop one.`,
    );
  }
  return out;
}

/** IV/25 with each entry's curated HD in place of the one it prints, and the entries it leaves out. see README.md#crossed-hd-numbers */
export function applyTyc2HdCorrections(
  rows: readonly Tyc2HdRow[],
  corrections: readonly Tyc2HdCorrection[],
  from: Declared,
): Tyc2HdRow[] {
  const printed = iv25HdSets(rows);
  const replace = plannedTycHdReplacements(corrections, (tyc) => [...(printed.get(tyc) ?? [])], 'IV/25', from);
  const rekeyed = rekeyedEntries(rows, corrections, from);
  const corrected = rows.map((r): Tyc2HdRow => {
    const tyc = rekeyed.get(r.tyc);
    if (tyc !== undefined) return { ...r, tyc, statedBy: 'hd_rekeyed' };
    const hd = replace.get(r.tyc);
    return hd === undefined ? r : { ...r, hd };
  });
  return [...corrected, ...hdExtensionRows(rows, corrections, from)];
}

/** The entry each re-keyed IV/25 row belongs to, by the entry it is printed on. see README.md#a-number-on-the-wrong-entry */
function rekeyedEntries(
  rows: readonly Tyc2HdRow[], corrections: readonly Tyc2HdCorrection[], from: Declared,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const { tyc, hd, printedOn } of corrections) {
    if (printedOn === null) continue;
    const touched = rows.filter((r) => r.hd === hd || r.tyc === tyc || r.tyc === printedOn);
    if (touched.length !== 1 || touched[0].tyc !== printedOn || touched[0].hd !== hd) {
      const found = touched.map((r) => `TYC ${r.tyc} HD ${r.hd}`).join(', ') || 'none of them';
      throw new Error(`${from.file} takes HD ${hd} off TYC ${printedOn} for TYC ${tyc}, but IV/25 prints ${found}: a re-keyed row moves the one number IV/25 gives the pair.`);
    }
    out.set(printedOn, tyc);
  }
  return out;
}

/** see README.md#crossed-hd-numbers */
function hdExtensionRows(
  rows: readonly Tyc2HdRow[], corrections: readonly Tyc2HdCorrection[], from: Declared,
): Tyc2HdRow[] {
  return corrections.filter((c) => c.authority === 'hd_extension' && c.printedOn === null).map(({ tyc, hd }) => {
    const printed = rows.find((r) => r.tyc === tyc || r.hd === hd);
    if (printed !== undefined) {
      throw new Error(`${from.file} adds TYC ${tyc} HD ${hd}, but IV/25 prints TYC ${printed.tyc} HD ${printed.hd}: an hd_extension row only fills what IV/25 leaves out.`);
    }
    return { tyc, hd, nHd: 1, nTyc: 1, statedBy: 'hd_extension' };
  });
}

/** SIMBAD's TYC → HD pull with each entry's curated HD in place of the one it names. see README.md#crossed-hd-numbers */
export function applySimbadTycHdCorrections(
  pull: ReadonlyMap<string, SimbadTycHdRow>,
  corrections: readonly Tyc2HdCorrection[],
  from: Declared,
): Map<string, SimbadTycHdRow> {
  const named = (tyc: string): readonly number[] => {
    const row = pull.get(tyc);
    return row === undefined ? [] : hdNumbers(row);
  };
  const out = new Map(pull);
  for (const [tyc, hd] of plannedTycHdReplacements(corrections, named, 'SIMBAD', from)) {
    out.set(tyc, { ...pull.get(tyc)!, hdIdents: [String(hd)] });
  }
  return out;
}
