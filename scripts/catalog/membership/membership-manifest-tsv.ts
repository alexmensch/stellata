// See README.md#files-in-this-area.

import { defineArtifact, nullableCell } from '../../util/tsv/artifact-pure';
import { compareSourceIds, idCell, idListCell, sourceIdCell } from '../../util/tsv/table-pure';
import { canonicalKeyOf, compareDesignations, starDesignations } from '../../sid/sid-pure';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { flamsteedText, parseFlamsteed } from '../flamsteed/flamsteed-text-pure';
import { BINDING_CLASSES, type BindingClass } from './ledger-rows-pure';
import type { LabelMergeRecord } from '../classic-ids/label-merge/label-merge-pure';
import type { Flamsteed } from '../../../src/catalog-format/record/catalog-pure';
import { compareCodeUnits } from '../../../src/astro-core/order-pure';

/** Multi-value separator inside `hd_alt` / `hr_alt` / `routes`. */
export const MANIFEST_VALUE_SEPARATOR = '|';

export function joinManifestValues(values: readonly (string | number)[]): string {
  return values.map(String).join(MANIFEST_VALUE_SEPARATOR);
}

export const MANIFEST_COLUMNS = [
  'tyc', 'hip', 'hd', 'hd_alt', 'hr', 'hr_alt', 'gl', 'flam',
  'gaia_source_id', 'binding', 'routes', 'term', 'origin_key',
] as const;
export type ManifestColumn = (typeof MANIFEST_COLUMNS)[number];

/** Which term of `/docs/catalog-driver.md#1-the-driver-model`'s union admitted the row, or `sol`, the Sun's own.
 *  `magnitude-term/README.md#the-column-is-the-ledger`. */
export const MEMBERSHIP_TERMS = ['primaries', 'magnitude', 'sol'] as const;
export type MembershipTerm = (typeof MEMBERSHIP_TERMS)[number];

export function isSolRecord(r: { readonly term: MembershipTerm }): boolean {
  return r.term === 'sol';
}

export interface ManifestRecord {
  tyc: string | null;
  hip: number | null;
  hd: number | null;
  hdAlt: number[];
  hr: number | null;
  hrAlt: number[];
  gl: string | null;
  flam: Flamsteed | null;
  /** Kept as a string: a DR3 source_id exceeds Number.MAX_SAFE_INTEGER. */
  gaiaSourceId: string | null;
  binding: BindingClass;
  routes: string;
  term: MembershipTerm;
  /** The record's lineage origin key (../lineage/identity/README.md). */
  originKey: string;
}

/** The cells a record's designations come from. */
export type ManifestIdentity = Pick<ManifestRecord, 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl' | 'gaiaSourceId' | 'term'>;

type CellOf = (c: ManifestColumn) => string;
type Fail = (message: string) => never;

function cellParsers(cell: CellOf, fail: Fail) {
  const parsed = <T>(c: ManifestColumn, parse: (raw: string) => T): T => {
    try {
      return parse(cell(c));
    } catch (e) {
      return fail(`${c}: ${(e as Error).message}`);
    }
  };
  return {
    parsed,
    text: (c: ManifestColumn): string | null => (cell(c) === '' ? null : cell(c)),
    oneOf: <T extends string>(c: ManifestColumn, allowed: readonly T[]): T => {
      const v = cell(c);
      return (allowed as readonly string[]).includes(v) ? v as T : fail(`${c} "${v}" is not one of ${allowed.join(' | ')}`);
    },
  };
}

/** Throws, through `fail`, on any cell the column cannot hold. */
export function manifestIdentity(cell: CellOf, fail: Fail): ManifestIdentity {
  const { parsed, text, oneOf } = cellParsers(cell, fail);
  const ints = (c: ManifestColumn): number[] => parsed(c, (raw) => idListCell(raw, MANIFEST_VALUE_SEPARATOR));
  return {
    hip: parsed('hip', idCell),
    hd: parsed('hd', idCell),
    hdAlt: ints('hd_alt'),
    hr: parsed('hr', idCell),
    hrAlt: ints('hr_alt'),
    gl: text('gl'),
    gaiaSourceId: parsed('gaia_source_id', sourceIdCell),
    term: oneOf('term', MEMBERSHIP_TERMS),
  };
}

/** Builds a record from a row's cells as written. Throws, through `fail`, on
 *  any cell the column cannot hold. */
export function manifestRecord(cell: CellOf, fail: Fail): ManifestRecord {
  const { parsed, text, oneOf } = cellParsers(cell, fail);
  const { hip, hd, hdAlt, hr, hrAlt, gl, gaiaSourceId, term } = manifestIdentity(cell, fail);
  return {
    tyc: text('tyc'),
    hip,
    hd,
    hdAlt,
    hr,
    hrAlt,
    gl,
    flam: parsed('flam', (raw) => (raw === '' ? null : parseFlamsteed(raw) ?? fail(`flam "${raw}" is not a number and a constellation`))),
    gaiaSourceId,
    binding: oneOf('binding', BINDING_CLASSES),
    routes: cell('routes'),
    term,
    originKey: cell('origin_key') || fail('origin_key is empty'),
  };
}

/** A row from its merged labels (README.md#columns). */
export function labelledManifestRecord(
  term: Exclude<MembershipTerm, 'magnitude'>,
  r: LabelMergeRecord,
  binding: BindingClass,
  originKey: string,
): ManifestRecord {
  return {
    tyc: r.tyc,
    hip: r.hip,
    hd: r.hd,
    hdAlt: [...r.hdAlt],
    hr: r.hr,
    hrAlt: [...r.hrAlt],
    gl: r.gl,
    flam: null,
    gaiaSourceId: r.gaiaSourceId,
    binding,
    routes: '',
    term,
    originKey,
  };
}

/** A magnitude-term row: every classical cell empty, the source_id its whole
 *  identity. */
export function magnitudeManifestRecord(sourceId: string, originKey: string): ManifestRecord {
  return {
    tyc: null, hip: null, hd: null, hdAlt: [], hr: null, hrAlt: [], gl: null, flam: null,
    gaiaSourceId: sourceId,
    binding: 'gaia_native',
    routes: '',
    term: 'magnitude',
    originKey,
  };
}

/** The `starDesignations` set a manifest row stands in for — the membership
 *  term's half of SID resolution. */
export function manifestDesignations(r: ManifestIdentity): string[] {
  return starDesignations({
    isSol: isSolRecord(r),
    hip: r.hip,
    hd: r.hd,
    hr: r.hr,
    hdAlt: r.hdAlt,
    hrAlt: r.hrAlt,
    gl: r.gl,
    gaiaSourceId: r.gaiaSourceId,
    syntheticId: null,
  });
}

/** SID canonical-key order, then TYC, then source — a total order over
 *  committed inputs, so a regeneration diffs by content and never by walk order. */
export function sortManifestRecords(records: readonly ManifestRecord[]): ManifestRecord[] {
  return records
    .map((record) => ({ record, key: canonicalKeyOf(manifestDesignations(record)) }))
    .sort((a, b) => compareDesignations(a.key, b.key)
      || compareCodeUnits(a.record.tyc ?? '', b.record.tyc ?? '')
      || compareSourceIds(a.record.gaiaSourceId, b.record.gaiaSourceId))
    .map((d) => d.record);
}

export const MEMBERSHIP_MANIFEST = defineArtifact({
  file: DATA_FILES.membershipManifest,
  columns: MANIFEST_COLUMNS,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'as-given',
  decode: (row) => manifestRecord((c) => row.raw(c), (m) => row.fail(m)),
  encode: (r) => ({
    tyc: nullableCell(r.tyc),
    hip: nullableCell(r.hip),
    hd: nullableCell(r.hd),
    hd_alt: joinManifestValues(r.hdAlt),
    hr: nullableCell(r.hr),
    hr_alt: joinManifestValues(r.hrAlt),
    gl: nullableCell(r.gl),
    flam: r.flam === null ? '' : flamsteedText(r.flam),
    gaia_source_id: nullableCell(r.gaiaSourceId),
    binding: r.binding,
    routes: r.routes,
    term: r.term,
    origin_key: r.originKey,
  }),
});
