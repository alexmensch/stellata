// What the manifest holds otherwise than the last release's, and the check that the written lists account for all of it. See README.md.

import type { SameasEdge } from '../../../sid/sid-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { RECORD_KEY_COLUMNS, type IdentityCells } from '../../lineage/identity/identity-pure';
import {
  manifestDesignations, manifestIdentity, MANIFEST_COLUMNS, MEMBERSHIP_MANIFEST, type ManifestColumn, type ManifestRecord,
} from '../membership-manifest-tsv';
import { pairRecords } from './record-pairing-pure';

/** A manifest row's cells under the columns its own header names. */
export type ManifestCells = Readonly<Record<string, string>>;

export interface ManifestTable {
  readonly columns: readonly string[];
  readonly rows: Iterable<ManifestCells>;
}

export const RELEASE_CHANGES = ['added', 'dropped', 'cell', 'designation-gone', 'designation-moved', 'column-added', 'column-dropped'] as const;
export type ReleaseChangeKind = (typeof RELEASE_CHANGES)[number];

/** see README.md#the-two-lists */
export interface ReleaseChange extends IdentityCells {
  readonly change: ReleaseChangeKind;
  readonly origin_key: string;
  readonly cell: string;
  readonly was: string;
  readonly now: string;
}

/** One record's origin key, in the last release and now. */
export interface Rekey {
  readonly was: string;
  readonly now: string;
}

export interface ReleaseDiff {
  readonly changes: readonly ReleaseChange[];
  readonly rekeys: readonly Rekey[];
}

const KEY = 'origin_key' satisfies ManifestColumn;
const HOLDER_SEPARATOR = '|';
const cellsOf: (record: ManifestRecord) => ManifestCells = MEMBERSHIP_MANIFEST.encode;

function designationsOf(cells: ManifestCells): string[] {
  const fail = (message: string): never => { throw new Error(`${cells[KEY]}: ${message}`); };
  return manifestDesignations(manifestIdentity((c) => cells[c] ?? fail(`no ${c} column`), fail));
}

const changeOf = (change: ReleaseChangeKind, cells: ManifestCells, cell = '', was = '', now = ''): ReleaseChange => ({
  change, origin_key: cells[KEY] ?? '', ...Object.fromEntries(RECORD_KEY_COLUMNS.map((c) => [c, cells[c] ?? ''])) as unknown as IdentityCells, cell, was, now,
});

const without = (columns: readonly string[], others: readonly string[]): string[] => columns.filter((c) => !others.includes(c));

const sharedColumns = (before: ManifestTable): string[] => before.columns.filter((c) => (MANIFEST_COLUMNS as readonly string[]).includes(c));

/** The designations in `of`, with every one a stored edge chain joins to them. */
function reachable(of: Iterable<string>, edges: readonly SameasEdge[]): Set<string> {
  const out = new Set(of);
  for (let size = -1; size !== out.size;) {
    size = out.size;
    for (const { a, b } of edges) if (out.has(a) || out.has(b)) out.add(a).add(b);
  }
  return out;
}

interface Holder {
  readonly key: string;
  readonly designations: readonly string[];
}

/** Those of `records` that hold any of `designations`. */
function holdersOf(designations: ReadonlySet<string>, records: Iterable<ManifestRecord>): Holder[] {
  const out: Holder[] = [];
  if (designations.size === 0) return out;
  for (const record of records) {
    const held = manifestDesignations(record);
    if (held.some((d) => designations.has(d))) out.push({ key: record.originKey, designations: held });
  }
  return out;
}

/** Every designation `before` holds that `after` holds nowhere, or on other records: each record under its key now. */
function designationMoves(before: readonly Holder[], after: readonly Holder[]): ReleaseChange[] {
  const was = new Map<string, string[]>();
  const now = new Map<string, string[]>();
  for (const { key, designations } of before) for (const d of designations) pushTo(was, d, key);
  for (const { key, designations } of after) for (const d of designations) if (was.has(d)) pushTo(now, d, key);
  const keys = (held: readonly string[]): string => [...held].sort().join(HOLDER_SEPARATOR);
  return [...was].flatMap(([d, held]) => {
    const holds = now.get(d);
    if (holds === undefined) return [changeOf('designation-gone', {}, d, keys(held))];
    return keys(holds) === keys(held) ? [] : [changeOf('designation-moved', {}, d, keys(held), keys(holds))];
  });
}

/** Holds neither side's cells beyond the records that differ: build:membership runs this under a heap cap. */
export function releaseDiff(before: ManifestTable, after: readonly ManifestRecord[], storedEdges: readonly SameasEdge[]): ReleaseDiff {
  const shared = sharedColumns(before);
  const byKey = new Map(after.map((record, i) => [record.originKey, i]));
  const unchanged = new Set<number>();
  const beforeRest: ManifestCells[] = [];
  for (const cells of before.rows) {
    const at = byKey.get(cells[KEY]);
    const now = at === undefined ? undefined : cellsOf(after[at]);
    if (at !== undefined && shared.every((c) => cells[c] === now![c])) unchanged.add(at);
    else beforeRest.push(cells);
  }
  const changed = after.filter((_, i) => !unchanged.has(i));
  const rest = changed.map(cellsOf);
  const beforeSets = beforeRest.map(designationsOf);
  const restSets = changed.map(manifestDesignations);
  const near = reachable([...beforeSets, ...restSets].flat(), storedEdges);
  // An unchanged record sharing a designation with a changed one makes it key neither, as in SID allocation.
  const context = holdersOf(near, after.filter((_, i) => unchanged.has(i)));
  const { pairs, dropped, added } = pairRecords(beforeSets, [...restSets, ...context.map((c) => c.designations)], storedEdges);
  const changes: ReleaseChange[] = [
    ...without(before.columns, MANIFEST_COLUMNS).map((c) => changeOf('column-dropped', {}, c)),
    ...without(MANIFEST_COLUMNS, before.columns).map((c) => changeOf('column-added', {}, c)),
    ...dropped.map((i) => changeOf('dropped', beforeRest[i])),
    ...added.filter((i) => i < rest.length).map((i) => changeOf('added', rest[i])),
    ...designationMoves(
      [...beforeSets.map((designations, b) => ({ key: rest[pairs.get(b) ?? -1]?.[KEY] ?? beforeRest[b][KEY], designations })), ...context],
      [...restSets.map((designations, i) => ({ key: rest[i][KEY], designations })), ...context],
    ),
  ];
  const rekeys: Rekey[] = [];
  for (const [b, a] of pairs) {
    const was = beforeRest[b];
    const now = rest[a];
    if (now === undefined) {
      changes.push(changeOf('dropped', was));
      continue;
    }
    for (const c of shared) if (c !== KEY && was[c] !== now[c]) changes.push(changeOf('cell', now, c, was[c], now[c]));
    if (was[KEY] !== now[KEY]) rekeys.push({ was: was[KEY], now: now[KEY] });
  }
  return { changes, rekeys };
}

/** What precedes the colon: a key's catalogue, a designation's namespace. */
const namespaceOf = (text: string): string => text.slice(0, text.indexOf(':'));

type DesignationChange = 'designation-gone' | 'designation-moved';

/** see README.md#the-summary */
export type ReleaseDiffCounts = Readonly<Record<
  | `release.${Exclude<ReleaseChangeKind, 'cell' | DesignationChange>}`
  | `release.${DesignationChange}.${string}`
  | `release.cell.${Exclude<ManifestColumn, 'origin_key'>}`
  | `release.rekeyed.${string}`,
  number
>>;

export function releaseDiffCounts({ changes, rekeys }: ReleaseDiff): ReleaseDiffCounts {
  const counts: Record<string, number> = {};
  for (const kind of ['added', 'dropped', 'column-added', 'column-dropped']) counts[`release.${kind}`] = 0;
  for (const c of MANIFEST_COLUMNS) if (c !== KEY) counts[`release.cell.${c}`] = 0;
  const names = [
    ...changes.map(({ change, cell }) => {
      switch (change) {
        case 'cell': return `release.cell.${cell}`;
        case 'designation-gone': case 'designation-moved': return `release.${change}.${namespaceOf(cell)}`;
        default: return `release.${change}`;
      }
    }),
    ...rekeys.map(({ was, now }) => `release.rekeyed.${namespaceOf(was)}.${namespaceOf(now)}`),
  ];
  for (const name of names.sort()) counts[name] = (counts[name] ?? 0) + 1;
  return counts as ReleaseDiffCounts;
}

const rowText = (c: ReleaseChange): string => `${c.change} ${c.cell} "${c.was}" -> "${c.now}"`;

/** Every way `diff` fails to turn `before` into `after`, cell for cell, or pairs two stars; empty when it accounts for all of it. */
export function unaccounted(
  before: ManifestTable, after: readonly ManifestRecord[], diff: ReleaseDiff, storedEdges: readonly SameasEdge[],
): string[] {
  const problems: string[] = [];
  const of = (kind: ReleaseChangeKind) => diff.changes.filter((c) => c.change === kind);
  const keys = (kind: ReleaseChangeKind) => new Set(of(kind).map((c) => c.origin_key));
  const columns = (kind: ReleaseChangeKind) => of(kind).map((c) => c.cell).sort().join();
  if (columns('column-added') !== without(MANIFEST_COLUMNS, before.columns).sort().join()) problems.push('column-added rows do not name the columns the release lacks');
  if (columns('column-dropped') !== without(before.columns, MANIFEST_COLUMNS).sort().join()) problems.push('column-dropped rows do not name the columns the manifest lacks');

  const baseline = new Map<string, ManifestCells>();
  for (const cells of before.rows) baseline.set(cells[KEY], cells);
  const added = keys('added');
  const wasKey = new Map(diff.rekeys.map((r) => [r.now, r.was]));
  const edits = new Map<string, ReleaseChange>(of('cell').map((c) => [`${c.origin_key}\t${c.cell}`, c]));
  const shared = sharedColumns(before).filter((c) => c !== KEY);
  const same: ManifestRecord[] = [];
  const wasHolders: Holder[] = [];
  const nowHolders: Holder[] = [];
  for (const record of after) {
    const now = cellsOf(record);
    const key = record.originKey;
    const holds = (): Holder => ({ key, designations: manifestDesignations(record) });
    if (added.delete(key)) {
      nowHolders.push(holds());
      continue;
    }
    const from = wasKey.get(key) ?? key;
    wasKey.delete(key);
    const was = baseline.get(from);
    if (was === undefined) {
      problems.push(`${key}: no release record, and not listed as added`);
      nowHolders.push(holds());
      continue;
    }
    baseline.delete(from);
    if (from === key && shared.every((c) => was[c] === now[c])) same.push(record);
    else {
      const held = designationsOf(was);
      const { designations } = holds();
      const isIn = (names: ReadonlySet<string>) => designations.some((d) => names.has(d));
      if (!isIn(new Set(held)) && !isIn(reachable(held, storedEdges))) problems.push(`${key}: paired with the release's ${from}, which names another star`);
      wasHolders.push({ key, designations: held });
      nowHolders.push({ key, designations });
    }
    for (const c of shared) {
      const edit = edits.get(`${key}\t${c}`);
      edits.delete(`${key}\t${c}`);
      if (was[c] === now[c] ? edit !== undefined : edit?.was !== was[c] || edit.now !== now[c]) {
        problems.push(`${key}: ${c} "${was[c]}" -> "${now[c]}", listed as ${edit === undefined ? 'unchanged' : `"${edit.was}" -> "${edit.now}"`}`);
      }
    }
  }
  for (const [key, was] of baseline) wasHolders.push({ key, designations: designationsOf(was) });
  for (const key of keys('dropped')) if (!baseline.delete(key)) problems.push(`${key}: listed as dropped, and the manifest holds it or the release never did`);
  const sharing = holdersOf(new Set([...wasHolders, ...nowHolders].flatMap((h) => h.designations)), same);
  const moves = new Set(designationMoves([...wasHolders, ...sharing], [...nowHolders, ...sharing]).map(rowText));
  for (const row of [...of('designation-gone'), ...of('designation-moved')].map(rowText)) if (!moves.delete(row)) problems.push(`${row}: listed, and not so`);
  return [
    ...problems,
    ...[...baseline.keys()].map((key) => `${key}: a release record the manifest lacks, not listed as dropped`),
    ...[...added].map((key) => `${key}: listed as added, and no manifest record`),
    ...[...moves].map((row) => `${row}: not listed`),
    ...[...wasKey.keys()].map((key) => `${key}: listed as re-keyed, and no manifest record`),
    ...[...edits.keys()].map((key) => `${key.replaceAll('\t', ' ')}: listed as changed, and no manifest record`),
  ];
}
