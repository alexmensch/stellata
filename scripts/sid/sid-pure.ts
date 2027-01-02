// Pure algebra for the SID registry: designation grammar, canonical-key
// ladder, same-as classes, the registry codecs, and the
// head-snapshot + append-only checks. Contracts in /docs/sid.md#3-designation-namespaces through /docs/sid.md#5-synthetic-key-churn-wds-re-subdivision.

import { UnionFind } from '../util/union-find-pure';
import { createHash } from 'node:crypto';

import type { Declared } from '../util/sources/source';
import { readTable, type TableRow, type TableSpec } from '../util/tsv/table-pure';
import {
  decodeLedgerRow, LEDGER_COLUMNS, type LedgerRow,
} from './ledger-pure';
import { KINDS, type Kind } from '../../src/catalogue-interface/declarations';
import { ascending, compareCodeUnits } from '../../src/astro-core/order-pure';

// ---- Designation grammar (/docs/sid.md#3-designation-namespaces) -------------------------------

const NAMESPACE_RE = /^[a-z0-9_]+$/;

export interface Designation {
  ns: string;
  key: string;
}

export function parseDesignation(d: string): Designation {
  const colon = d.indexOf(':');
  if (colon <= 0) throw new Error(`designation "${d}": missing namespace separator`);
  const ns = d.slice(0, colon);
  const key = d.slice(colon + 1);
  if (!NAMESPACE_RE.test(ns)) throw new Error(`designation "${d}": bad namespace "${ns}"`);
  if (key.length === 0 || /\s/.test(key)) {
    throw new Error(`designation "${d}": key must be non-empty with no whitespace`);
  }
  return { ns, key };
}

export function isValidDesignation(d: string): boolean {
  try {
    parseDesignation(d);
    return true;
  } catch {
    return false;
  }
}

// ---- Star designation extraction (/docs/sid.md#3-designation-namespaces scripts/sid/README.md) -

/** Runtime synthetic-companion key prefix (`Star.syntheticId`,
 *  `catalog-row-index-map.json` `bySynth`); stripped to the `synth:` key. */
export const SYNTH_RUNTIME_PREFIX = 'synth-';
const SYNTH_NAMESPACE = 'synth:';

/** Every stored edge between a synthetic key and a key of `namespace`, in either direction: the runtime synthetic id and the bare other value. */
function syntheticEdges(edges: readonly SameasEdge[], namespace: 'gaia_dr3' | 'hd'): (readonly [string, string])[] {
  const prefix = `${namespace}:`;
  return edges.flatMap(({ a, b }) => [[a, b], [b, a]]).flatMap(([synth, other]) => (
    synth.startsWith(SYNTH_NAMESPACE) && other.startsWith(prefix) ? [[runtimeSyntheticId(synth), other.slice(prefix.length)] as const] : []));
}

/** Runtime synthetic id → the Gaia DR3 source_id a stored same-as edge calls
 *  the same physical star. Companion promotion consults it so a member the
 *  catalogue already holds under that source is recognised rather than minted
 *  a twin — the row's own cells are empty, so nothing else can see the link. */
export const syntheticGaiaBridges = (edges: readonly SameasEdge[]): Map<string, string> => new Map(syntheticEdges(edges, 'gaia_dr3'));

/** HD → runtime synthetic id: /scripts/catalog/parse/README.md#per-row-pipeline. */
export const hdSyntheticBridges = (edges: readonly SameasEdge[]): Map<number, string> => (
  new Map(syntheticEdges(edges, 'hd').map(([synth, hd]) => [Number(hd), synth])));

export interface StarDesignationFields {
  isSol: boolean;
  hip: number | null;
  hd: number | null;
  hr: number | null;
  /** Further HD / HR numbers this record answers to, beyond the one the
   *  single-valued field carries. Carried only where the pair is unresolved, so
   *  the record renders both components' light and both numbers reach it
   *  (`/scripts/catalog/classic-ids/label-merge/README.md#an-alias-stops-at-the-blend`)
   * —
   *  which is why both key the same-as class. Required, not optional: this
   *  extractor has to derive one designation set for SID allocation and the
   *  membership parity gate alike, and an omitted field is exactly the silent
   *  divergence `catalog-designations.ts` exists to prevent. */
  hdAlt: readonly number[];
  hrAlt: readonly number[];
  /** The Gliese/GJ cell as the record states it; whitespace collapses to `_` per /docs/sid.md#3-designation-namespaces. */
  gl: string | null;
  gaiaSourceId: string | null;
  /** Synthetic key WITH its `synth-` prefix, or null. */
  syntheticId: string | null;
}

export function hipDesignation(hip: number): string {
  return `hip:${hip}`;
}

/** The `gl:` designation of a raw GJ cell, never of a normalised key. */
export function glDesignation(cell: string): string {
  return `gl:${cell.trim().replace(/\s+/g, '_')}`;
}

/** hipDesignation's inverse; throws on any other designation. */
export function hipOfDesignation(d: string): number {
  const { ns, key } = parseDesignation(d);
  const hip = Number(key);
  if (ns !== 'hip' || !Number.isInteger(hip) || hip <= 0) throw new Error(`designation "${d}": not a HIP`);
  return hip;
}

/** A runtime synthetic id (`synth-<wds_id>-<comp>`) as its `synth:` designation. */
export function synthDesignation(syntheticId: string): string {
  if (!syntheticId.startsWith(SYNTH_RUNTIME_PREFIX)) {
    throw new Error(`synthetic id "${syntheticId}" lacks the ${SYNTH_RUNTIME_PREFIX} prefix`);
  }
  return `${SYNTH_NAMESPACE}${syntheticId.slice(SYNTH_RUNTIME_PREFIX.length)}`;
}

/** The inverse of `synthDesignation`. */
function runtimeSyntheticId(designation: string): string {
  return `${SYNTH_RUNTIME_PREFIX}${designation.slice(SYNTH_NAMESPACE.length)}`;
}

/** External designations for one catalog star: the one extractor (README.md#designation-extraction--where-each-namespace-comes-from). */
export function starDesignations(f: StarDesignationFields): string[] {
  const d: string[] = [];
  if (f.isSol) d.push('sol:sun');
  if (f.hip !== null && f.hip > 0) d.push(hipDesignation(f.hip));
  if (f.hd !== null) d.push(`hd:${f.hd}`);
  for (const hd of f.hdAlt) d.push(`hd:${hd}`);
  if (f.hr !== null) d.push(`hr:${f.hr}`);
  for (const hr of f.hrAlt) d.push(`hr:${hr}`);
  if (f.gl) d.push(glDesignation(f.gl));
  if (f.syntheticId) d.push(synthDesignation(f.syntheticId));
  if (f.gaiaSourceId !== null) d.push(`gaia_dr3:${f.gaiaSourceId}`);
  return d;
}

// ---- Canonical-key ladder (/docs/sid.md#42-canonical-key--stability-first) ----------------------------

const LADDER_BEFORE_GAIA = ['sol', 'hip', 'hd', 'hr', 'gl'] as const;
const LADDER_AFTER_GAIA = ['synth', 'cloud', 'lg', 'shell'] as const;
const GAIA_RANK = LADDER_BEFORE_GAIA.length;

export function namespaceRank(ns: string): number {
  const pre = (LADDER_BEFORE_GAIA as readonly string[]).indexOf(ns);
  if (pre >= 0) return pre;
  if (ns.startsWith('gaia_')) return GAIA_RANK;
  const post = (LADDER_AFTER_GAIA as readonly string[]).indexOf(ns);
  if (post >= 0) return GAIA_RANK + 1 + post;
  throw new Error(
    `namespace "${ns}" has no canonical-key ladder position — ` +
      `extend the ladder in scripts/sid/sid-pure.ts (/docs/sid.md#10-adding-a-future-object-type--the-recipe step 1)`,
  );
}

const DIGITS_RE = /^\d+$/;

function trailingInt(s: string): number | null {
  const m = /(\d+)$/.exec(s);
  return m ? Number(m[1]) : null;
}

/** Ladder-first total order; earlier = preferred canonical key. Within the
 *  gaia_* rank, earlier releases sort first; keys compare numerically when
 *  both are all-digits, else lexicographically. */
export function compareDesignations(a: string, b: string): number {
  const da = parseDesignation(a);
  const db = parseDesignation(b);
  const ra = namespaceRank(da.ns);
  const rb = namespaceRank(db.ns);
  if (ra !== rb) return ra - rb;
  if (da.ns !== db.ns) {
    const ta = trailingInt(da.ns);
    const tb = trailingInt(db.ns);
    if (ta !== null && tb !== null && ta !== tb) return ta - tb;
    return compareCodeUnits(da.ns, db.ns);
  }
  if (DIGITS_RE.test(da.key) && DIGITS_RE.test(db.key)) {
    return ascending(BigInt(da.key), BigInt(db.key));
  }
  return compareCodeUnits(da.key, db.key);
}

export function canonicalKeyOf(designations: Iterable<string>): string {
  let best: string | null = null;
  for (const d of designations) {
    if (best === null || compareDesignations(d, best) < 0) best = d;
  }
  if (best === null) throw new Error('canonicalKeyOf: empty designation set');
  return best;
}

// ---- Ledger / registry codecs (/docs/sid.md#43-ledger--datasidledgertsv) ---------------------

export type { LedgerRow };

const SAMEAS_COLUMNS = ['a', 'b', 'note'] as const;
const SAMEAS_OVERRIDE_COLUMNS = ['a', 'b', 'fault', 'note'] as const;
const OBJECT_MINT_COLUMNS = ['key', 'kind'] as const;

export const LEDGER_HEADER = LEDGER_COLUMNS.join('\t');
export const SAMEAS_HEADER = SAMEAS_COLUMNS.join('\t');
export const SOL_OBJECTS_HEADER = OBJECT_MINT_COLUMNS.join('\t');
export const SHELL_OBJECTS_HEADER = OBJECT_MINT_COLUMNS.join('\t');

export interface SameasEdge {
  a: string;
  b: string;
}

function registryRows<C extends string>(spec: TableSpec<C>, text: string): TableRow<C>[] {
  return [...readTable({ ...spec, exact: true }, text)];
}

export interface RegistryFile<R> {
  readonly rows: R[];
  readonly lines: string[];
}

export function registryFile<C extends string, R>(
  spec: TableSpec<C>,
  decode: (row: TableRow<C>) => R,
  text: string,
): RegistryFile<R> {
  const rows = registryRows(spec, text);
  return { rows: rows.map(decode), lines: rows.map((row) => row.rawLine) };
}

function sameasEdges(columns: readonly ('a' | 'b' | 'fault' | 'note')[], text: string, from: Declared): SameasEdge[] {
  return registryRows({ ...from, columns }, text).map((row) => {
    const a = row.raw('a');
    const b = row.raw('b');
    parseDesignation(a);
    parseDesignation(b);
    return { a, b };
  });
}

/** One bridges/ file. */
export const parseSameasTsv = (text: string, from: Declared): SameasEdge[] => sameasEdges(SAMEAS_COLUMNS, text, from);

/** The curated overrides, whose `fault` only the errata register reads (/data/errata/README.md#the-fault-column). */
export const parseSameasOverridesTsv = (text: string, from: Declared): SameasEdge[] => sameasEdges(SAMEAS_OVERRIDE_COLUMNS, text, from);

export interface SolObjectRow {
  key: string;
  kind: Kind;
}

/** A `key\tkind` mint list (sol-objects / shell-objects), each key valid
 *  under the `<ns>:<key>` designation grammar. */
function parseObjectMintTsv(text: string, from: Declared, ns: string): SolObjectRow[] {
  return registryRows({ ...from, columns: OBJECT_MINT_COLUMNS }, text).map((row) => {
    const key = row.raw('key');
    parseDesignation(`${ns}:${key}`);
    return { key, kind: row.oneOf('kind', KINDS) };
  });
}

export function parseSolObjectsTsv(text: string, from: Declared): SolObjectRow[] {
  return parseObjectMintTsv(text, from, 'sol');
}

export function parseShellObjectsTsv(text: string, from: Declared): SolObjectRow[] {
  return parseObjectMintTsv(text, from, 'shell');
}

// ---- Structural validation (/docs/sid.md#45-ci-guard check 1) -------------------

export function validateLedger(rows: LedgerRow[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  rows.forEach((row, i) => {
    if (row.sid !== i + 1) {
      errors.push(`sid ${row.sid} at row ${i + 1}: sids must be dense and ascending from 1`);
    }
    if (!isValidDesignation(row.canonicalKey)) {
      errors.push(`sid ${row.sid}: canonical key "${row.canonicalKey}" fails the designation grammar`);
    } else {
      try {
        namespaceRank(parseDesignation(row.canonicalKey).ns);
      } catch (e) {
        errors.push(`sid ${row.sid}: ${(e as Error).message}`);
      }
    }
    if (keys.has(row.canonicalKey)) {
      errors.push(`sid ${row.sid}: duplicate canonical key "${row.canonicalKey}"`);
    }
    keys.add(row.canonicalKey);
    if (!(KINDS as readonly string[]).includes(row.kind)) {
      errors.push(`sid ${row.sid}: bad kind "${row.kind}"`);
    }
  });
  return errors;
}

// ---- Head snapshot + append-only check ----
// /docs/sid.md#43-ledger--datasidledgertsv, /docs/sid.md#45-ci-guard

export interface HeadTriple {
  rows: number;
  max_sid: number;
  sha256: string;
}

export interface LedgerHead {
  ledger: HeadTriple;
  /** Absent from heads written before events.tsv existed — readers treat
   *  absence as a zero-row frozen base. */
  events?: HeadTriple;
}

/** Hash of the data lines, each LF-terminated; the header line is pinned by
 *  the exact header check, not hashed. */
export function sha256OfDataLines(dataLines: string[]): string {
  const h = createHash('sha256');
  for (const line of dataLines) h.update(`${line}\n`, 'utf-8');
  return h.digest('hex');
}

/** Over the file's text, read straight off its lines (sid first) so the
 *  984k-row ledger is never decoded: valid only for a text the registry
 *  codec already accepted, whose data lines each end in LF. */
function headTriple(text: string): HeadTriple {
  const body = text.slice(text.indexOf('\n') + 1);
  let rows = 0;
  let max = 0;
  for (let at = 0; at < body.length; at = body.indexOf('\n', at) + 1) {
    max = Math.max(max, Number(body.slice(at, body.indexOf('\t', at))));
    rows++;
  }
  return { rows, max_sid: max, sha256: createHash('sha256').update(body, 'utf-8').digest('hex') };
}

export function computeLedgerHead(ledgerText: string, eventsText: string): LedgerHead {
  return { ledger: headTriple(ledgerText), events: headTriple(eventsText) };
}

export const EMPTY_HEAD_TRIPLE: HeadTriple = {
  rows: 0,
  max_sid: 0,
  sha256: sha256OfDataLines([]),
};

/** Append-only check against a frozen base head: the base's rows must
 *  survive byte-identical as the file's prefix. `newSidsPastBaseMax`
 *  additionally requires appended sids > base.max_sid (ledger only —
 *  a new retirement may legitimately retire an old sid). */
export function checkAppendOnly(
  base: HeadTriple,
  dataLines: string[],
  label: string,
  opts: { newSidsPastBaseMax: boolean },
): string[] {
  const errors: string[] = [];
  if (dataLines.length < base.rows) {
    errors.push(`${label}: ${dataLines.length} rows < frozen base ${base.rows} — rows deleted`);
    return errors;
  }
  const prefixSha = sha256OfDataLines(dataLines.slice(0, base.rows));
  if (prefixSha !== base.sha256) {
    errors.push(
      `${label}: frozen prefix (first ${base.rows} rows) was edited, deleted from, or ` +
        `reordered — the ledger is append-only (/docs/sid.md#45-ci-guard)`,
    );
  }
  if (opts.newSidsPastBaseMax) {
    const appended = registryRows(
      { file: label, columns: LEDGER_COLUMNS, hint: 'The ledger is append-only (/docs/sid.md#45-ci-guard).' },
      [LEDGER_HEADER, ...dataLines.slice(base.rows), ''].join('\n'),
    ).map(decodeLedgerRow);
    for (const { sid } of appended) {
      if (!(sid > base.max_sid)) {
        errors.push(`${label}: appended sid ${sid} not > frozen max_sid ${base.max_sid}`);
      }
    }
  }
  return errors;
}

// ---- Same-as classes + allocation ----
// /docs/sid.md#41-same-as-equivalence-graph, /docs/sid.md#44-allocation,
// /docs/sid.md#5-synthetic-key-churn-wds-re-subdivision

export interface AmbiguousDesignation {
  designation: string;
  objects: number[];
}

export interface SameAsClasses {
  classes: UnionFind;
  /** Per object, its designations less the ambiguous ones. */
  kept: string[][];
  ambiguous: AmbiguousDesignation[];
  /** Class root → the objects in it; an object with no kept designation is
   *  in none. */
  objectsByClass: Map<string, number[]>;
}

/** The same-as graph over each object's designations plus the stored edges.
 *  A designation carried by more than one object names a catalogue
 *  granularity (an HD number covering both members of a pair), not one
 *  physical object: it is dropped first, so it can neither key a ledger row
 *  nor fuse two objects' identities. Throws on a stored edge naming one,
 *  which would put it back in the graph. */
export function sameAsClasses(
  designationSets: readonly (readonly string[])[],
  storedEdges: readonly SameasEdge[],
): SameAsClasses {
  const owners = new Map<string, number[]>();
  designationSets.forEach((ds, i) => {
    for (const d of new Set(ds)) {
      const list = owners.get(d);
      if (list) list.push(i);
      else owners.set(d, [i]);
    }
  });
  const ambiguous: AmbiguousDesignation[] = [];
  for (const [designation, objs] of owners) {
    if (objs.length > 1) ambiguous.push({ designation, objects: objs });
  }
  const ambiguousSet = new Set(ambiguous.map((a) => a.designation));
  const kept = designationSets.map((ds) => [...new Set(ds)].filter((d) => !ambiguousSet.has(d)));
  const ambiguousEdges = storedEdges.filter((e) => ambiguousSet.has(e.a) || ambiguousSet.has(e.b));
  if (ambiguousEdges.length > 0) {
    throw new Error(
      `stored same-as edge(s) name a designation more than one object carries ` +
        `(/docs/sid.md#41-same-as-equivalence-graph): ` +
        ambiguousEdges.map((e) => `${e.a} = ${e.b}`).join(', '),
    );
  }

  const classes = new UnionFind();
  for (const ds of kept) {
    for (const d of ds) classes.add(d);
    for (let k = 1; k < ds.length; k++) classes.union(ds[0], ds[k]);
  }
  for (const edge of storedEdges) {
    classes.add(edge.a);
    classes.add(edge.b);
    classes.union(edge.a, edge.b);
  }
  const objectsByClass = new Map<string, number[]>();
  kept.forEach((ds, i) => {
    if (ds.length === 0) return;
    const root = classes.find(ds[0]);
    const list = objectsByClass.get(root);
    if (list) list.push(i);
    else objectsByClass.set(root, [i]);
  });
  return { classes, kept, ambiguous, objectsByClass };
}
