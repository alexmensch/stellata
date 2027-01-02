// The frozen primary tables membership is seeded from, indexed by the designations they publish. See README.md.

import { normaliseGjKey } from '../simbad/simbad-namespace-ladder-pure';
import type { FlamsteedIndex } from '../flamsteed/flamsteed-pure';
import type {
  Bsc5Row,
  Cns5Row,
  CrossIndexRow,
  Tyc2HdRow,
} from '../classic-ids/classic-ids-parse';
import type { GlieseIndex } from '../gliese-parse-pure';
import type { Tycho2Row } from '../tycho2-parse';
import type { TycSources } from '../parse/gaia-xmatch';
import type { Hip2Table } from '../sources/hip2-source';
import type { SimbadXids } from '../spectral/spectral-resolve';

/** `cns5 = 0` is the Sun. */
export const CNS5_SUN = 0;

/** Strip an already-normalised Gliese key to its bare catalogue number.
 *
 *  Not `glieseNumber` (`../classic-ids/classic-id-overlay-pure.ts`), which
 *  reads a raw designation and answers `null` for the V/70A supplement's own
 *  `NN 3001` / `Wo 9722` spellings. Attestation has to reach those rows, so the
 *  fold runs over `normaliseGjKey`'s output instead. */
export function bareGjKey(key: string): string {
  return key.replace(/[A-Z]+$/, '');
}

/** The tables a Gaia binding is derived from — the four sources
 *  `../membership/binding/binding-derivation-pure.ts` walks, plus the GJ bridges that
 *  let CNS5's renumbered row answer for the record's cell. */
export interface BindingTables {
  cns5: readonly Cns5Row[];
  /** Normalised GJ key → the other GJ keys a stored same-as bridge declares the
   *  same star (`data/sid/sameas-overrides.tsv`, `gl:` ↔ `gl:` rows). */
  glAliases: ReadonlyMap<string, readonly string[]>;
  tycToSource: TycSources;
  hipToSource: ReadonlyMap<number, string>;
  simbadBySourceId: ReadonlyMap<string, SimbadXids>;
  simbadSourceless: readonly SimbadXids[];
}

export interface PrimaryTables extends BindingTables {
  iv25: readonly Tyc2HdRow[];
  v50: readonly Bsc5Row[];
  iv27a: readonly CrossIndexRow[];
  gliese: GlieseIndex;
  /** HIP numbers I/239 publishes a row for. */
  hipI239: ReadonlySet<number>;
  /** HD numbers I/239's own `HD` column publishes. */
  hdI239: ReadonlySet<number>;
  /** I/239's HIP → HD pairing, for the rows publishing both. */
  i239HipHd: ReadonlyMap<number, number>;
  /** The van Leeuwen 2007 (/data/papers/index.md#vanleeuwen2007) HIP2
   *  re-reduction: every HIP it publishes, and the positions it solves. */
  hip2: Hip2Table;
  tycho2: ReadonlyMap<string, Tycho2Row>;
  flamsteed: FlamsteedIndex;
}

export interface Cns5Index {
  /** Exact, per-letter and bare forms: see README.md#files-in-this-area. */
  cns5Keys: Set<string>;
  /** The same keys without the bare fold from a component row: a bare number
   *  answers only where CNS5 lists it without letters. What a binding takes off
   *  the row is one component's Gaia source, so folding would hand a primary
   *  whichever sibling the file lists first (`../classic-ids/README.md#the-gj-fold-stops-at-the-component`). */
  cns5ByOwnKey: Map<string, Cns5Row>;
}

export interface PrimaryIndex extends Cns5Index {
  hdToTycs: Map<number, string[]>;
  /** The HDs of `hdToTycs` whose entry the curated corrections state, not IV/25. */
  correctedHds: ReadonlyMap<number, Exclude<Tyc2HdRow['statedBy'], 'iv25'>>;
  tycToHds: Map<string, Tyc2HdRow[]>;
  hrSet: Set<number>;
  v50Hd: Set<number>;
}

export function indexPrimaries(t: PrimaryTables): PrimaryIndex {
  const hdToTycs = new Map<number, string[]>();
  const tycToHds = new Map<string, Tyc2HdRow[]>();
  const correctedHds = new Map<number, Exclude<Tyc2HdRow['statedBy'], 'iv25'>>();
  for (const row of t.iv25) {
    if (row.statedBy !== 'iv25') correctedHds.set(row.hd, row.statedBy);
    const tycs = hdToTycs.get(row.hd) ?? [];
    tycs.push(row.tyc);
    hdToTycs.set(row.hd, tycs);
    const hds = tycToHds.get(row.tyc) ?? [];
    hds.push(row);
    tycToHds.set(row.tyc, hds);
  }
  const hrSet = new Set(t.v50.map((r) => r.hr));
  const v50Hd = new Set<number>();
  for (const r of t.v50) if (r.hd !== null) v50Hd.add(r.hd);
  return {
    hdToTycs, correctedHds, tycToHds, hrSet, v50Hd, ...indexCns5(t.cns5),
  };
}

export function indexCns5(rows: readonly Cns5Row[]): Cns5Index {
  const cns5Keys = new Set<string>();
  const cns5ByOwnKey = new Map<string, Cns5Row>();
  const set = (key: string, r: Cns5Row, own: boolean): void => {
    cns5Keys.add(key);
    if (own && !cns5ByOwnKey.has(key)) cns5ByOwnKey.set(key, r);
  };
  for (const r of rows) {
    const bare = normaliseGjKey(r.gj);
    if (bare === null) continue;
    const comp = (r.gjComp ?? '').trim().toUpperCase();
    set(`${bare}${comp}`, r, true);
    set(bare, r, comp === '');
    for (const letter of comp) set(`${bare}${letter}`, r, true);
  }
  return { cns5Keys, cns5ByOwnKey };
}

const GL_DESIGNATION_PREFIX = 'gl:';

/** The `gl:` ↔ `gl:` rows of the stored same-as edges, as normalised GJ keys
 *  each way: a designation-renumbering bridge says both numbers name one star,
 *  so a primary or SIMBAD naming either names the record. */
export function glAliasesFromEdges(
  edges: readonly { a: string; b: string }[],
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const keyOf = (d: string): string | null => d.startsWith(GL_DESIGNATION_PREFIX)
    ? normaliseGjKey(d.slice(GL_DESIGNATION_PREFIX.length).replace(/_/g, ' '))
    : null;
  for (const { a, b } of edges) {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka === null || kb === null) continue;
    out.set(ka, [...(out.get(ka) ?? []), kb]);
    out.set(kb, [...(out.get(kb) ?? []), ka]);
  }
  return out;
}

/** A record's normalised GJ key with every bridged spelling — the exact forms,
 *  and each of them bare. */
export function glKeyVariants(
  key: string, aliases: ReadonlyMap<string, readonly string[]>,
): { exact: string[]; bare: string[] } {
  const exact = [...new Set([key, ...(aliases.get(key) ?? []), ...(aliases.get(bareGjKey(key)) ?? [])])];
  return { exact, bare: [...new Set(exact.map(bareGjKey))] };
}

/** Every form of `glKeyVariants`, exact and bare interleaved per spelling. */
export function glKeyForms(key: string, aliases: ReadonlyMap<string, readonly string[]>): string[] {
  const { exact } = glKeyVariants(key, aliases);
  return [...new Set(exact.flatMap((k) => [k, bareGjKey(k)]))];
}

/** The CNS5 row a record's own `gl` cell reaches, first form to answer. */
export function cns5RowFor(
  gl: string | null,
  cns5Rows: ReadonlyMap<string, Cns5Row>,
  aliases: ReadonlyMap<string, readonly string[]>,
): Cns5Row | undefined {
  const key = normaliseGjKey(gl);
  if (key === null) return undefined;
  return glKeyForms(key, aliases).map((k) => cns5Rows.get(k)).find((r) => r !== undefined);
}
