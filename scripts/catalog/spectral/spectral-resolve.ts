// The seven-tier spectral resolver and the SIMBAD sp_type index it walks.
// See README.md.

import { type ApsisRow } from '../../../src/catalog-format/record/catalog-pure';
import {
  emptySimbadNamespaceIndex,
  indexSimbadRow,
  simbadHipKey,
  walkSimbadNamespaces,
  type SimbadNamespace,
  type SimbadNamespaceIndex,
  type SimbadRecordKeys,
} from '../simbad/simbad-namespace-ladder-pure';
import type { Declared } from '../../util/sources/source';
import { sourceRowRef, type AnySourceRowRef, type RowKeyed } from '../../util/sources/row-ref-pure';
import { readTable } from '../../util/tsv/table-pure';
import {
  classifyFromGspspec,
  classifyFromSimbad,
  type SpectralInfo,
} from '../../../src/catalog-format/spectral/spectral-classify';
import type { CascadeResult, CascadeRefusal, CitedValue } from '../cascade-result';

/** SIMBAD's object-type code for a confirmed double/multiple star — the
 *  otype value that marks a record `unresolved` when nothing resolves. */
export const SIMBAD_OTYPE_MULTIPLE = '**';

/** Per-source SIMBAD spectral-classification row from
 *  `data/simbad/simbad_sptype.tsv`. `spType` is the canonical
 *  Morgan-Keenan string (free of variability-type contamination by
 *  SIMBAD's schema split). `spQual` is the per-row quality letter
 *  (A=best, … E=worst); `otype` is SIMBAD's object-type classification
 *  (separate column — never bleeds into sp_type). Both carried for
 *  display + future filtering, but the spectral resolver consumes only
 *  spType. */
/** The designations SIMBAD's `ident` table hangs on the object it holds under
 *  a Gaia DR3 source_id — the frozen sp_type pull's cross-ID columns. */
export interface SimbadXids {
  /** SIMBAD's object. */
  oid: number;
  hip: number | null;
  tyc: string | null;
  gj: string | null;
}

export interface SimbadSpectralRow {
  spType: string | null;
  spQual: string | null;
  otype: string | null;
  /** SIMBAD's own Gaia DR3 id for the object. A designation tier reaching a
   *  row that states a DIFFERENT one has reached another star — see
   *  README.md#a-stated-gaia-id-the-record-contradicts-ends-the-walk. */
  sourceId: string | null;
  /** The pull row, by its SIMBAD oid. */
  ref: AnySourceRowRef;
}

/** SIMBAD sp_type under all four namespaces. */
export type SimbadSpectralIndex = SimbadNamespaceIndex<SimbadSpectralRow>;

export function emptySimbadSpectralIndex(): SimbadSpectralIndex {
  return emptySimbadNamespaceIndex<SimbadSpectralRow>();
}

/** Parses the TSV `refresh:simbad-sptype` produces.
 *  source_id is kept as a string for the same > Number.MAX_SAFE_INTEGER
 *  reason `parseGaiaApsisTsv` uses. A row is indexed under every namespace it
 *  carries; the rows the pull enumerated by SIMBAD oid alone carry none and
 *  index nowhere. */
const SPTYPE_TABLE_COLUMNS = ['simbad_oid', 'source_id', 'sp_type', 'hip', 'tyc', 'gj', 'sp_qual', 'otype'] as const;

export interface SimbadSptype {
  spectral: SimbadSpectralIndex;
  xids: Map<string, SimbadXids>;
  sourcelessXids: SimbadXids[];
}

export function parseSimbadSptypeTsv(text: string, from: Declared & RowKeyed<number>): SimbadSptype {
  const index = emptySimbadSpectralIndex();
  const xids = new Map<string, SimbadXids>();
  const sourcelessXids: SimbadXids[] = [];
  for (const row of readTable({ ...from, columns: SPTYPE_TABLE_COLUMNS }, text)) {
    const spType = row.text('sp_type');
    const spQual = row.text('sp_qual');
    const otype = row.text('otype');
    const keys: SimbadRecordKeys = {
      sourceId: row.sourceId('source_id'),
      hip: row.int('hip'),
      tyc: row.text('tyc'),
      gl: row.text('gj'),
    };
    const rowXids: SimbadXids = { oid: row.requiredId('simbad_oid'), hip: keys.hip, tyc: row.raw('tyc') || null, gj: row.raw('gj') || null };
    if (keys.sourceId !== null) {
      if (xids.has(keys.sourceId)) throw new Error(`${from.file} has two rows keyed source_id=${keys.sourceId}. ${from.hint}`);
      xids.set(keys.sourceId, rowXids);
    } else sourcelessXids.push(rowXids);
    const indexed = indexedKeys(keys, spType, otype);
    if (indexed === null) continue;
    indexSimbadRow(
      index, indexed, { spType, spQual, otype, sourceId: keys.sourceId, ref: sourceRowRef(from, row.requiredId('simbad_oid')) },
      // No key repeats in the committed file (../naming/README.md#the-union-policy
      // adds rows,
      // never a second row under one key). On a designation key the row stating
      // a type is the verdict a pull that did emit two would need; two rows both
      // stating one cannot be ordered here and are a curation fault.
      (namespace, key, incumbent, candidate) => {
        if (namespace === 'source_id') {
          throw new Error(`${from.file} has two rows keyed source_id=${key}. ${from.hint}`);
        }
        if (incumbent.spType === null) return candidate;
        if (candidate.spType === null) return incumbent;
        throw new Error(
          `${from.file} has two rows keyed ${namespace}=${key}, `
            + `both stating a spectral type (${incumbent.spType} / `
            + `${candidate.spType}). Curate the pair or ${from.hint}`,
        );
      },
    );
  }
  return { spectral: index, xids, sourcelessXids };
}

/** A typeless row is never a match and loses every tie, so only the multiple-star
 *  flag build-catalog reads off `bySourceId` keeps one in the index: about half
 *  the manifest-wide table carries no type. */
function indexedKeys(keys: SimbadRecordKeys, spType: string | null, otype: string | null): SimbadRecordKeys | null {
  if (spType) return keys;
  if (otype !== SIMBAD_OTYPE_MULTIPLE || keys.sourceId === null) return null;
  return { sourceId: keys.sourceId, hip: null, tyc: null, gl: null };
}

/** The resolver's tiers in priority order — the one statement of them, and the
 *  partition the walk tallies `spectralBy*` over. `none` is a record no tier
 *  classifies; it renders as `SPECTRAL_UNKNOWN`. */
const SPECTRAL_VIA_VALUES = ['curated', 'simbad', 'gspspec', 'none'] as const;
export type SpectralVia = (typeof SPECTRAL_VIA_VALUES)[number];

export interface SpectralValue {
  info: SpectralInfo;
  spectDisplay: string;
}

/** A typed row a tier reached and did not take: a SIMBAD row stating another
 *  star's Gaia id, or a type string the classifier cannot parse. A SIMBAD
 *  refusal names the namespace that reached the row. */
type SimbadSpectralRefusalReason = 'gaia_id_contradicts' | 'unclassifiable';

export type SpectralRefusal =
  | CascadeRefusal<'simbad', SimbadSpectralRefusalReason> & { readonly namespace: SimbadNamespace }
  | CascadeRefusal<'gspspec', 'unclassifiable'>;

/** A curated type with the `SPTYPE_OVERRIDES` row it was read from. */
export type CuratedSpectral = SpectralValue & { readonly ref: AnySourceRowRef };

/** A curated MK string, classified where it is curated: one that does not
 *  classify is a curation fault, so the curated tier never refuses. */
export function curatedSpectralValue(spType: string, fail: (message: string) => never): SpectralValue {
  const info = classifyFromSimbad(spType);
  return info ? { info, spectDisplay: spType } : fail(`curated sp_type "${spType}" does not classify`);
}

/** One record's designations, plus its curated type
 *  (`../record/curated-records.ts`), which outranks a HIP-keyed one, and its
 *  own Apsis row. */
export interface SpectralInputs extends SimbadRecordKeys {
  curated: SpectralValue | null;
  apsis: CitedValue<ApsisRow> | null;
}

export interface SpectralSources {
  simbad: SimbadSpectralIndex;
  /** `SPTYPE_OVERRIDES`. */
  sptypeOverrides: ReadonlyMap<number, CuratedSpectral>;
}

export type SpectralResolution = CascadeResult<
  {
    curated: SpectralValue;
    simbad: SpectralValue & { namespace: SimbadNamespace };
    gspspec: SpectralValue;
  },
  SpectralRefusal
>;

/** A row is this record's only while nothing in it says otherwise. Both ids
 *  present and differing is SIMBAD stating they are separate stars, so the
 *  match is refused and the walk continues — the read side of the pull's
 *  corroboration rule (README.md#a-stated-gaia-id-the-record-contradicts-ends-the-walk).
 * On the source_id tier the two are equal by construction. A row with no
 *  sp_type is no candidate at all. */
function matchSimbadRow(
  row: SimbadSpectralRow,
  recordSourceId: string | null,
): SpectralValue | SimbadSpectralRefusalReason | null {
  if (!row.spType) return null;
  if (recordSourceId && row.sourceId && row.sourceId !== recordSourceId) {
    return 'gaia_id_contradicts';
  }
  const info = classifyFromSimbad(row.spType);
  return info ? { info, spectDisplay: row.spType } : 'unclassifiable';
}

export interface SimbadSpectralHit {
  readonly value: SpectralValue & { namespace: SimbadNamespace };
  readonly ref: AnySourceRowRef;
}

/** The SIMBAD tier alone: the four namespaces in ladder order, each refused
 *  row pushed onto `refusals`. */
export function resolveSimbadSpectral(
  simbad: SimbadSpectralIndex, keys: SimbadRecordKeys, refusals: SpectralRefusal[],
): SimbadSpectralHit | null {
  const hit = walkSimbadNamespaces(simbad, keys, (row, namespace) => {
    const match = matchSimbadRow(row, keys.sourceId);
    if (typeof match !== 'string') return match === null ? null : { value: match, ref: row.ref };
    refusals.push({ tier: 'simbad', reason: match, ref: row.ref, namespace });
    return null;
  });
  return hit === null ? null : { value: { ...hit.value.value, namespace: hit.namespace }, ref: hit.value.ref };
}

/** Seven-tier spectral resolver: a curated HIP override, the four SIMBAD
 *  namespaces in ladder order, Gaia DR3 GSP-Spec, else `none`.
 *  Which tier exists for which population is in `./README.md#the-resolver`.
 * */
export function resolveSpectralInfo(
  keys: SpectralInputs,
  { simbad, sptypeOverrides }: SpectralSources,
): SpectralResolution {
  const refusals: SpectralRefusal[] = [];
  if (keys.curated !== null) return { via: 'curated', value: keys.curated, evidence: [], refusals };
  const hip = simbadHipKey(keys.hip);
  const override = hip === null ? undefined : sptypeOverrides.get(hip);
  if (override !== undefined) {
    const { ref, ...value } = override;
    return { via: 'curated', value, evidence: [ref], refusals };
  }
  const hit = resolveSimbadSpectral(simbad, keys, refusals);
  if (hit) return { via: 'simbad', value: hit.value, evidence: [hit.ref], refusals };
  const esphs = keys.apsis?.value.spectraltypeEsphs;
  if (keys.apsis !== null && esphs) {
    const { ref } = keys.apsis;
    const info = classifyFromGspspec(esphs);
    if (info) return { via: 'gspspec', value: { info, spectDisplay: esphs }, evidence: [ref], refusals };
    refusals.push({ tier: 'gspspec', reason: 'unclassifiable', ref });
  }
  return { via: 'none', refusals };
}
