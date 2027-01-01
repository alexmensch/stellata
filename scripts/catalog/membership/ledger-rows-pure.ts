// The membership ledgers' row shapes and the closed sets the generator and its lineage share. See README.md#files-in-this-area.

import { RECORD_KEY_COLUMNS, type RecordIdentifiers } from '../lineage/identity/identity-pure';

/** The record-parity reason enum (/docs/catalog-driver.md#61-record-parity) for records the primaries admit that the spine lacked. */
export const ADDITION_REASONS = [
  'admitted:hd_link_gap',
  'admitted:hd_omitted',
  'admitted:hip_omitted',
  'admitted:cns5_census',
] as const;
export type AdditionReason = (typeof ADDITION_REASONS)[number];

/** A primary's row whose every designation a spine record already answers to,
 *  so admitting it would make that record's SID key ambiguous. Ledgered onto
 *  the record it resolves to rather than admitted; the suffix is that record's
 *  designation. */
export const COMPONENT_REASON_PREFIX = 'component:';
export type ComponentReason = `${typeof COMPONENT_REASON_PREFIX}${string}`;

export const OWN_CANDIDATE_REASONS = [
  'refused_mag', 'refused_sibling', 'withheld', 'runner_up', 'component',
] as const;
export type OwnCandidateReason = (typeof OWN_CANDIDATE_REASONS)[number];

/** A primaries row's unshipped candidate: why it was not shipped, and the origin key of the row that proposed it. */
export interface OwnCandidate {
  readonly reason: OwnCandidateReason;
  readonly of: string;
}

export const LEDGER_COLUMNS = [...RECORD_KEY_COLUMNS, 'reason'] as const;
export interface AdditionLedgerRow extends RecordIdentifiers {
  reason: AdditionReason | ComponentReason;
}

export const BINDING_REVIEW_VERDICTS = ['contested', 'collision', 'unconfirmed', 'disposed'] as const;
export type BindingReviewVerdict = (typeof BINDING_REVIEW_VERDICTS)[number];
export const BINDING_REVIEW_KEY_COLUMNS = ['tyc', 'hip', 'hd', 'gl'] as const;

/** The record a queue row and its disposition join on. */
export function bindingReviewKey(
  row: Record<(typeof BINDING_REVIEW_KEY_COLUMNS)[number], string>,
): string {
  return BINDING_REVIEW_KEY_COLUMNS.map((c) => row[c]).join('|');
}

export const BINDING_REVIEW_COLUMNS = [
  'tyc', 'hip', 'hd', 'hr', 'gl', 'verdict', 'derived_source_id',
  'derived_via', 'candidates', 'rejected', 'v_mag', 'v_via', 'derived_g',
  'derived_simbad', 'identity_source_id', 'identity_g', 'identity_separation_arcsec',
] as const;
export type BindingReviewRow = Record<Exclude<(typeof BINDING_REVIEW_COLUMNS)[number], 'verdict'>, string> & {
  verdict: BindingReviewVerdict;
};

/** Why a HIP two Tycho-2 entries carry sits on neither. */
export const PAIR_REVIEW_REASONS = [
  'unwitnessed', 'no_entry_matches', 'several_match', 'gate_refused',
] as const;
export type PairReviewReason = (typeof PAIR_REVIEW_REASONS)[number];

export const PAIR_REVIEW_COLUMNS = [...RECORD_KEY_COLUMNS, 'entries', 'reason'] as const;
/** see merge-derivation/pair-rule/README.md#the-pair-review-queue */
export interface PairReviewRow extends RecordIdentifiers {
  entries: readonly string[];
  reason: PairReviewReason;
}

/** Why a V/70A row founds no record: seeding/README.md#the-v70a-cohort. */
export const V70A_LISTED_REASONS = [
  'component', 'hd_on_record', 'star_on_record', 'cns5_components', 'unidentified',
] as const;
export type V70aListedReason = (typeof V70A_LISTED_REASONS)[number];

export const V70A_LISTED_COLUMNS = ['name', 'comp', 'reason', 'evidence'] as const;
/** see seeding/README.md#the-rows-it-lists */
export interface V70aListedRow {
  /** V/70A's own `name` and `comp` cells. */
  name: string;
  comp: string;
  reason: V70aListedReason;
  evidence: string;
}

/** How the row's `gaia_source_id` is justified: README.md#columns. */
export const BINDING_CLASSES = [
  'crosswalk_gated', 'simbad_corroborated', 'reviewed', 'position_witnessed', 'gaia_native', 'none',
] as const;
export type BindingClass = (typeof BINDING_CLASSES)[number];
