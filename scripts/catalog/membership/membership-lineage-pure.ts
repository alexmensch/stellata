// build:membership as a lineage stage: its reason codes, outcome union and serialiser, the four ledgers as views, and its count blocks with their totals and log. See README.md#membership-lineage.

import {
  LABEL_DISPOSITIONS, LABEL_FIELDS, dispositionFields,
  type HdHrDisposition, type AliasField, type LabelDisposition, type LabelField, type LabelFlip,
} from '../classic-ids/label-merge/label-merge-pure';
import { recordIdentifiersOf, type IdentityRow } from '../lineage/identity/identity-pure';
import { idCell, oneOfCell } from '../../util/tsv/table-pure';
import type { DiffJoin } from '../lineage/lineage-diff-pure';
import { lineageInvariant, NO_EXCEPTIONS, type LineageInvariant } from '../lineage/invariants/lineage-invariant-pure';
import { paramsOf, stageRow, type LineageParams, type LineageRow } from '../lineage/lineage-row-pure';
import {
  outcomeCode, refusalCode, retired, stageCodes, withParams, LIVE, type CodeDeclaration, type Retired, type StageCodes, type StageCounts,
} from '../lineage/reason-codes/reason-codes-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { decimalParam, enumParam, optional, textParam, type ParamDeclarations, type ParamValues } from '../lineage/reason-codes/code-params-pure';
import { PAIR_DISPOSITION_BASES } from './pair-review-dispositions-pure';
import { GATE_REASONS, type GateReason } from './binding/binding-gate-pure';
import type { IdentifierCell } from '../spine/primaries-audit-pure';
import { SPINE_CORRECTION_CELLS, type SpineCorrectionCell } from './spine-corrections/spine-corrections-pure';
import { BRIGHT_TIER_MAG_CEILING } from '../classic-ids/classic-id-overlay-pure';
import { BINDING_SOURCES, type BindingSource } from './binding/binding-derivation-pure';
import {
  BINDING_REVIEW_COLUMNS, COMPONENT_REASON_PREFIX,
  ADDITION_REASONS, BINDING_CLASSES, BINDING_REVIEW_VERDICTS, LABEL_DROP_CELLS, LABEL_DROP_REASONS,
  type BindingClass,
  type AdditionLedgerRow, type AdditionReason, type BindingReviewRow, type BindingReviewVerdict,
  type LabelDropCell, type LabelDropReason, type LabelDropRow, type OwnCandidate, type OwnCandidateReason,
} from './ledger-rows-pure';
import { BINDING_DISPOSITIONS, type BindingDisposition } from './binding/binding-review-dispositions-pure';
import { percentOf, sumOf } from '../../util/counts/tally-pure';
import {
  DERIVED_ONLY_CELLS, DERIVED_ONLY_CONFIRMS_BY_CELL, DERIVED_ONLY_MOVES_BY_CELL, DIFFERS_LINKS, DIFFERS_SETTLEMENTS_BY_CELL,
  isDisposable, isDisposableLink, UNLINKED_SETTLEMENTS_BY_CELL,
  type DerivedOnlyCell, type DerivedOnlyConfirm, type DerivedOnlyMove, type DerivedOnlyVerdict, type DiffersLink, type DiffersSettlement, type DisposableLink,
  type MergeDivergence,
  type UnlinkedLeaves,
  type UnlinkedSettlement,
  type UnlinkedStands,
} from './merge-derivation/merge-derivation-pure';
import { landingEntry } from './merge-derivation/label-edits-pure';
import {
  PAIR_DISPOSED_OWNERS, type PairDisposedOwner, type PairDisposedTarget, type PairQueued, type PairWitness,
} from './merge-derivation/pair-rule/pair-rule-pure';
import { DISPOSED_CELLS, type CellDispositionBasis, type DisposedCell, type UnlinkedDisposedCell } from './merge-derivation/cell-dispositions-pure';
import type { WitnessSeparation } from './positional-witness/positional-witness-pure';
import { KEY_CELLS, type KeyCell } from '../spine/association-audit-pure';
import {
  PAIR_REVIEW_REASONS, type MergeDivergenceKind, type MergeDivergenceRow, type PairReviewReason, type PairReviewRow,
} from './ledger-rows-pure';
import { MEMBERSHIP_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { milliCell } from '../../util/tsv/artifact-pure';
import { parseComponentRowKey } from '../../binaries/multiples-row-key-pure';
import { hipOfDesignation } from '../../sid/sid-pure';
import type { Tyc2HdRowId } from '../classic-ids/classic-ids-parse';

export const MEMBERSHIP_LINEAGE_BUDGET = { gzipBytes: 41_000_000, writeMs: 20_000 };

/** The text form of each record's origin SourceRowRef (../lineage/identity/README.md),
 *  built by the caller, which holds the declarations. */
export interface OriginKeys {
  /** By the row's index in the committed spine. */
  spine(index: number): string;
  tyc2Hd(row: Tyc2HdRowId): string;
  i239(hip: number): string;
  cns5(id: number): string;
  gaia(sourceId: string): string;
}


const ADDITION_BRANCHES = {
  'admitted:hd_link_gap': 'admit.hd-link-gap',
  'admitted:hd_omitted': 'admit.hd-omitted',
  'admitted:hip_omitted': 'admit.hip-omitted',
  'admitted:cns5_census': 'admit.cns5-census',
} as const satisfies Record<AdditionReason, string>;
type AdditionBranch = (typeof ADDITION_BRANCHES)[AdditionReason];

/** The binding classes a primaries row can ship; a magnitude-term row is always `gaia_native`. */
export type PrimariesBindingClass = Exclude<BindingClass, 'gaia_native'>;
/** An addition ships no review disposition's value. */
export type AdditionBindingClass = Exclude<PrimariesBindingClass, 'reviewed'>;
const SPINE_BINDING_CLASSES = [
  'crosswalk_gated', 'simbad_corroborated', 'reviewed', 'position_witnessed', 'none',
] as const satisfies readonly PrimariesBindingClass[];
const ADDITION_BINDING_CLASSES = [
  'crosswalk_gated', 'simbad_corroborated', 'position_witnessed', 'none',
] as const satisfies readonly AdditionBindingClass[];

const CLASS_BRANCHES = {
  crosswalk_gated: 'crosswalk-gated',
  simbad_corroborated: 'simbad-corroborated',
  reviewed: 'reviewed',
  position_witnessed: 'position-named',
  none: 'none',
} as const satisfies Record<PrimariesBindingClass, string>;
type ClassBranch<C extends PrimariesBindingClass> = (typeof CLASS_BRANCHES)[C];

const CLASS_DESCRIPTIONS = {
  crosswalk_gated: 'It ships a TYC, HIP or CNS5 candidate the binding gates passed.',
  simbad_corroborated: 'It ships the source SIMBAD\'s cross-IDs hold under its own designation, through the binding gates.',
  reviewed: 'It ships the value a committed review disposition settles.',
  position_witnessed: 'It ships the Gaia source its HIP\'s position names or lands on, which no catalogue link proposed.',
  none: 'It ships no Gaia source.',
} as const satisfies Record<PrimariesBindingClass, string>;

type SpineAdmitBranch = `admit.spine.${ClassBranch<(typeof SPINE_BINDING_CLASSES)[number]>}`;
type AdditionAdmitBranch = `${AdditionBranch}.${ClassBranch<AdditionBindingClass>}`;
const spineAdmitBranch = (c: PrimariesBindingClass): SpineAdmitBranch => `admit.spine.${CLASS_BRANCHES[c]}`;
const additionAdmitBranch = (r: AdditionReason, c: AdditionBindingClass): AdditionAdmitBranch => `${ADDITION_BRANCHES[r]}.${CLASS_BRANCHES[c]}`;

function classCodes<P extends string, C extends PrimariesBindingClass>(
  prefix: P, added: Readonly<Record<C, IsoDate>>, description: string, classes: readonly C[],
): Record<`${P}.${ClassBranch<C>}`, CodeDeclaration<typeof LIVE>> {
  return Object.fromEntries(classes.map(
    (c) => [`${prefix}.${CLASS_BRANCHES[c]}`, withParams(outcomeCode(added[c], `${description} ${CLASS_DESCRIPTIONS[c]}`), {})],
  )) as Record<`${P}.${ClassBranch<C>}`, CodeDeclaration<typeof LIVE>>;
}

/** The admission code of a floor source bound only where nothing else did, which `position-named` replaces. */
function retiredPositionCode<P extends string>(prefix: P, added: IsoDate, description: string): Record<`${P}.position-witnessed`, CodeDeclaration<Retired>> {
  return {
    [`${prefix}.position-witnessed`]: outcomeCode(added, `${description} It ships the floor source its HIP's carried position lands on, nothing else binding.`, 'none', retired('2026-12-29')),
  } as Record<`${P}.position-witnessed`, CodeDeclaration<Retired>>;
}

export const QUEUED_BINDING_OUTCOMES = ['contested', 'collision', 'unconfirmed', 'position-disputed'] as const;
export type QueuedBindingOutcome = (typeof QUEUED_BINDING_OUTCOMES)[number];
export const isQueuedOutcome = (o: string): o is QueuedBindingOutcome => (QUEUED_BINDING_OUTCOMES as readonly string[]).includes(o);
export const SETTLED_BINDING_OUTCOMES = ['bound', 'rescued', 'identified', 'position-placed', 'position-nearest', 'refused', 'sol'] as const;
export type SettledBindingOutcome = (typeof SETTLED_BINDING_OUTCOMES)[number];

/** The binding outcomes with a winner, whose code names the highest-precedence source proposing it. */
export const LED_SPINE_OUTCOMES = ['bound', 'rescued', 'identified', 'contested'] as const;
export const LED_ADDITION_OUTCOMES = ['bound', 'rescued', 'identified'] as const;
type LedSpineOutcome = (typeof LED_SPINE_OUTCOMES)[number];
/** A winner SIMBAD alone proposes ranks below every other passing candidate, so it is never contested. */
export const CONTESTED_LEADS = ['tyc', 'hip', 'cns5'] as const satisfies readonly BindingSource[];
type ContestedLead = (typeof CONTESTED_LEADS)[number];
type QueuedBranch =
  | `binding.contested.${ContestedLead}` | 'binding.collision' | 'binding.unconfirmed' | 'binding.position-disputed'
  | 'addition-binding.contested' | 'addition-binding.unconfirmed' | 'addition-binding.position-disputed';
/** Each queued code and the verdict its queue row carries: a disputed position queues as `contested`. */
const QUEUED_BRANCHES: readonly (readonly [BindingReviewVerdict, QueuedBranch])[] = [
  ...CONTESTED_LEADS.map((lead) => ['contested', `binding.contested.${lead}`] as const),
  ['collision', 'binding.collision'],
  ['unconfirmed', 'binding.unconfirmed'],
  ['contested', 'binding.position-disputed'],
  ['contested', 'addition-binding.contested'],
  ['unconfirmed', 'addition-binding.unconfirmed'],
  ['contested', 'addition-binding.position-disputed'],
];
type LedAdditionOutcome = (typeof LED_ADDITION_OUTCOMES)[number];

/** An outcome in `Led` carries the source leading its winner; any other carries none. */
type Led<O extends string, L extends O, S extends BindingSource = BindingSource> =
  | { readonly outcome: Exclude<O, L> }
  | { readonly outcome: L; readonly lead: S };

/** `outcome`, carrying the source leading its winner (`via[0]`) when it is one of `led`. */
export function withLead<O extends string, L extends string, S extends BindingSource = BindingSource>(
  outcome: O, led: readonly L[], via: readonly BindingSource[], leads: readonly S[],
): Led<O, L & O, S> {
  if (!(led as readonly string[]).includes(outcome)) return { outcome } as Led<O, L & O, S>;
  const lead = via[0];
  if (lead === undefined) throw new Error(`a ${outcome} binding names no source proposing its winner`);
  if (!(leads as readonly string[]).includes(lead)) throw new Error(`a ${outcome} binding cannot rest on ${lead} alone`);
  return { outcome: outcome as L & O, lead: lead as S };
}

export const ADDITION_BINDING_OUTCOMES = [
  'bound', 'rescued', 'identified', 'position-placed', 'position-nearest', 'on-spine', 'shared', 'refused', 'no-candidate',
] as const;
export type AdditionBindingOutcome = (typeof ADDITION_BINDING_OUTCOMES)[number];

export type CandidateRefusal = GateReason | 'runner-up';
/** Whose derivation weighed the refused candidate: a spine row's or an addition group's. */
export type RefusalSubject = 'spine' | 'addition';
const REFUSAL_BRANCHES = {
  spine: {
    mag: 'binding.gate-mag',
    sibling: 'binding.gate-sibling',
    'runner-up': 'binding.runner-up',
  },
  addition: {
    mag: 'addition-binding.gate-mag',
    sibling: 'addition-binding.gate-sibling',
    'runner-up': 'addition-binding.runner-up',
  },
} as const satisfies Record<RefusalSubject, Record<CandidateRefusal, string>>;
type RefusalBranch = (typeof REFUSAL_BRANCHES)[RefusalSubject][CandidateRefusal];

/** Whether the row a disposition settles is on the review queue (`contested`, `collision`) or was settled by the derivation. */
export const DISPOSITION_QUEUES = ['queued', 'settled'] as const;
export type DispositionQueue = (typeof DISPOSITION_QUEUES)[number];
type DispositionBranch = `disposition.${BindingDisposition}.${DispositionQueue}`;

/** The classical cells a manifest row can ship unattested: `hd` and `flam` leave the row instead (label-attestation/README.md#the-unattested-labels-leave-the-row). */
export const UNATTESTED_CELLS = ['hip', 'hr', 'gl'] as const satisfies readonly IdentifierCell[];
export type UnattestedCell = (typeof UNATTESTED_CELLS)[number];

const UNATTESTED_BRANCHES = {
  hip: 'unattested.hip',
  hr: 'unattested.hr',
  gl: 'unattested.gl',
} as const satisfies Record<UnattestedCell, string>;

const LABEL_DROP_BRANCHES = {
  flamsteed_unattested: 'label-drop.flamsteed-unattested',
  hd_unattested: 'label-drop.hd-unattested',
  hd_other_hip: 'label-drop.hd-other-hip',
} as const satisfies Record<LabelDropReason, string>;

const DISPOSITION_DESCRIPTIONS = {
  derived: 'A committed review disposition confirms the derived Gaia source.',
  other: 'A committed review disposition binds a Gaia source other than the derived one, on its stated evidence.',
  none: 'A committed review disposition leaves the record unbound.',
} as const satisfies Record<BindingDisposition, string>;

const DISPOSITION_QUEUE_DESCRIPTIONS = {
  queued: 'The derivation queued the row for review, as contested or a collision.',
  settled: 'The derivation settled the row by itself; the disposition overrides it.',
} as const satisfies Record<DispositionQueue, string>;

const LABEL_DESCRIPTIONS = {
  added: 'The classic-ID overlay adds a designation the spine row lacked.',
  'overlay-wins': 'The overlay and the spine disagree on a designation, and the overlay\'s value is taken.',
  'override-spine': 'A curated override keeps the spine\'s designation over the overlay\'s.',
  'override-value': 'A curated override sets the designation.',
  'close-pair': 'The close-pair rule sets the designation: four witnesses put it, or the HD it is paired with in V/50, on the record\'s own star.',
  'suppressed-collision': 'The overlay\'s designation already names another record, so it is not added.',
  'extra-alias': 'The overlay names a further value for a field, carried as an alias the record answers to.',
  'extra-sibling-rendered': 'The overlay\'s further value belongs to a companion drawn as its own star, so it is left to that star.',
  'extra-dropped': 'The overlay names a further value for a single-valued field; it is dropped.',
} as const satisfies Record<LabelDisposition, string>;

type LabelBranch =
  | `label.${Exclude<LabelDisposition, HdHrDisposition>}.${LabelField}`
  | `label.${HdHrDisposition}.${AliasField}`;
function labelBranch(d: LabelDisposition, f: LabelField): LabelBranch {
  if (!dispositionFields(d).includes(f)) throw new Error(`label merge: no ${d} disposition reaches the ${f} field`);
  return `label.${d}.${f}` as LabelBranch;
}

type RetiredLabelDisposition = Exclude<LabelDisposition, 'close-pair'>;
const RETIRED_LABEL_ADDED: Readonly<Record<RetiredLabelDisposition, IsoDate>> = {
  added: '2026-10-29', 'overlay-wins': '2026-10-29', 'override-spine': '2026-10-29', 'override-value': '2026-10-29', 'suppressed-collision': '2026-10-29',
  'extra-alias': '2026-10-29', 'extra-sibling-rendered': '2026-10-29', 'extra-dropped': '2026-10-29',
};

const RETIRED_LABEL_CODES = Object.fromEntries((Object.keys(RETIRED_LABEL_ADDED) as RetiredLabelDisposition[]).map(
  (d) => [`label.${d}`, outcomeCode(RETIRED_LABEL_ADDED[d], LABEL_DESCRIPTIONS[d], 'none', retired('2026-11-12'))],
)) as Record<`label.${RetiredLabelDisposition}`, CodeDeclaration<Retired>>;

const LABEL_ADDED: Readonly<Record<LabelBranch, IsoDate>> = {
  'label.added.flam': '2026-11-12', 'label.added.gl': '2026-11-12', 'label.added.hd': '2026-11-12', 'label.added.hip': '2026-11-12',
  'label.added.hr': '2026-11-12', 'label.close-pair.hd': '2026-12-30', 'label.close-pair.hr': '2026-12-30', 'label.extra-alias.hd': '2026-11-12', 'label.extra-alias.hr': '2026-11-12',
  'label.extra-dropped.flam': '2026-11-12', 'label.extra-dropped.gl': '2026-11-12', 'label.extra-dropped.hd': '2026-11-12',
  'label.extra-dropped.hip': '2026-11-12', 'label.extra-dropped.hr': '2026-11-12', 'label.extra-sibling-rendered.hd': '2026-11-12',
  'label.extra-sibling-rendered.hr': '2026-11-12', 'label.overlay-wins.flam': '2026-11-12', 'label.overlay-wins.gl': '2026-11-12',
  'label.overlay-wins.hd': '2026-11-12', 'label.overlay-wins.hip': '2026-11-12', 'label.overlay-wins.hr': '2026-11-12',
  'label.override-spine.flam': '2026-11-12', 'label.override-spine.gl': '2026-11-12', 'label.override-spine.hd': '2026-11-12',
  'label.override-spine.hip': '2026-11-12', 'label.override-spine.hr': '2026-11-12', 'label.override-value.flam': '2026-11-12',
  'label.override-value.gl': '2026-11-12', 'label.override-value.hd': '2026-11-12', 'label.override-value.hip': '2026-11-12',
  'label.override-value.hr': '2026-11-12', 'label.suppressed-collision.flam': '2026-11-12', 'label.suppressed-collision.gl': '2026-11-12',
  'label.suppressed-collision.hd': '2026-11-12', 'label.suppressed-collision.hip': '2026-11-12', 'label.suppressed-collision.hr': '2026-11-12',
};

const LABEL_FLIP_PARAMS = { label: textParam(), spine: textParam(), overlay: textParam(), applied: textParam() };

const LABEL_CODES = Object.fromEntries(LABEL_DISPOSITIONS.flatMap((d) => dispositionFields(d).map(
  (f): [LabelBranch, CodeDeclaration<typeof LIVE>] => {
    const branch = labelBranch(d, f);
    return [branch, withParams(outcomeCode(LABEL_ADDED[branch], `${LABEL_DESCRIPTIONS[d]} Identifier: ${f}.`), LABEL_FLIP_PARAMS)];
  },
))) as Record<LabelBranch, CodeDeclaration<typeof LIVE>>;

const ADMIT_DESCRIPTIONS = {
  spine: 'An AT-HYG spine row becomes a manifest row on the merge decision it records.',
  'admitted:hd_link_gap': 'An IV/25 Tycho-2 star with an HD below 100,000 that AT-HYG never linked is admitted.',
  'admitted:hd_omitted': 'An IV/25 Tycho-2 star with an HD of 100,000 or more, outside AT-HYG\'s subset, is admitted.',
  'admitted:hip_omitted': 'An I/239 Hipparcos star with no IV/25 entry is admitted.',
  'admitted:cns5_census': 'A CNS5 nearby-star census row the spine lacks is admitted.',
} as const satisfies Record<'spine' | AdditionReason, string>;

const ADMIT_MAGNITUDE = 'A Gaia DR3 source at or brighter than the V floor that no primaries record binds is admitted.';

const OWN_CANDIDATE_BRANCHES = {
  refused_mag: 'admit.magnitude.refused-mag',
  refused_sibling: 'admit.magnitude.refused-sibling',
  withheld: 'admit.magnitude.withheld',
  runner_up: 'admit.magnitude.runner-up',
  component: 'admit.magnitude.component',
} as const satisfies Record<OwnCandidateReason, string>;

const IDENTIFIED = 'Every candidate failed a gate, and SIMBAD\'s one object for the HIP and the HIP\'s own position both name a refused one, so that one binds.';
const UNCONFIRMED = 'SIMBAD\'s one object for the HIP names a refused candidate its position does not confirm, and the magnitude term admits that source as a record of its own; the row is queued for review.';
const IDENTITY_WITNESS = 'The source SIMBAD\'s one object for the HIP carries, a refused candidate, and its distance from the HIP\'s position at J1991.25 (empty where either position is missing).';
const SIBLING_MEASURED = 'The record ships Gaia\'s HIP cross-match, which SIMBAD\'s component letters would refuse, because that source carried back lands within Hipparcos\'s tolerance of the HIP\'s own position.';
const SIBLING_OVERRULED = 'SIMBAD\'s component letters would refuse the source the record ships, and it stands because the HIP\'s own position names it: as the one source it falls on, or as Gaia\'s HIP cross-match carried back within Hipparcos\'s tolerance.';
const MET = 'The two positions are met at the epoch where their combined carried error is smallest.';
const SIBLING_OVERRULED_BY_POSITION = 'SIMBAD\'s component letters would refuse the source the record ships, and it stands because the HIP\'s own position names it: as the one source it falls on, or as Gaia\'s HIP cross-match within Hipparcos\'s tolerance.';
const PLACED = 'The HIP\'s own Hipparcos position names one Gaia source, at most half as far off as any other, and the binding gates pass it, so the record binds it over the catalogue links\' choice.';
const PLACEMENT = 'The Gaia source the HIP\'s position names, its separation, and the source the catalogue links would have bound instead.';
const PLACEMENT_REFUSED = 'The Gaia source the HIP\'s position names, which a binding gate refuses, so the position does not decide the binding.';
const PLACED_PARAMS = { derived_source_id: textParam(), derived_via: textParam(), source_letters: textParam(), hip_letters: textParam() } as const;
const ADDITION_PLACED_PARAMS = { source_id: textParam(), via: textParam() } as const;
const PLACEMENT_PARAMS = {
  source_id: textParam(), separation_arcsec: decimalParam(3),
  g_mag: optional(decimalParam(3)), v_mag: optional(decimalParam(3)), over: optional(textParam()),
} as const;
const PLACEMENT_REFUSED_PARAMS = { ...PLACEMENT_PARAMS, refused: enumParam(GATE_REASONS) } as const;
const POSITIONED = 'No candidate binds, and HIP2\'s position carried to Gaia\'s epoch lands within a second of arc of a source the V floor keeps, so the brightest such source binds.';
const POSITION_BOUND = 'No candidate binds, and HIP2\'s position carried to Gaia\'s epoch lands within a second of arc of a source the V floor keeps, so the one the position names binds, else the brightest.';
const POSITION_NEAREST = 'No candidate binds, and HIP2\'s position lands within a second of arc of a source the V floor keeps, so the one the position names binds, else the brightest.';
const POSITION_NEAREST_WITNESS = 'The source the position witness bound, its distance from HIP2\'s position, its G beside the row\'s printed V, how many other floor sources sat as close, and the source Gaia\'s HIP cross-match names instead, if any.';
const POSITION_NEAREST_PARAMS = {
  source_id: textParam(), separation_arcsec: decimalParam(3), g_mag: optional(decimalParam(3)), v_mag: optional(decimalParam(3)),
  others: textParam(), disputed_by: optional(textParam()),
} as const;
const POSITION_WITNESS = 'The source the position witness bound, its distance from HIP2\'s carried position, its G beside the row\'s printed V, how many other floor sources sat as close, and the source Gaia\'s HIP cross-match names instead, if any.';
const POSITION_DISPUTED = 'The position witness binds a floor source, and Gaia\'s HIP cross-match names another; the row ships the witness\'s source and is queued for review as contested.';

const SPINE_LED_DESCRIPTIONS = {
  bound: 'One Gaia source survives both binding gates with no passing rival, and the record binds to it.',
  rescued: 'Every candidate failed a gate, and SIMBAD files the record\'s own TYC under the one the sibling gate refused, so that one binds.',
  identified: IDENTIFIED,
  contested: 'The binding winner has a runner-up that also passed both gates; precedence chose it and the row is queued for review.',
} as const satisfies Record<LedSpineOutcome, string>;

/** An addition group's binding codes describe the group, admitted or ledgered as a component. */
const ADDITION_GROUP_LED_DESCRIPTIONS = {
  bound: 'The addition group\'s own Gaia source survives both gates and is no other record\'s.',
  rescued: 'The addition group\'s candidates all failed a gate, and SIMBAD\'s witness under its TYC rescued one.',
  identified: IDENTIFIED,
} as const satisfies Record<LedAdditionOutcome, string>;

const ADDITION_LED_DESCRIPTIONS = {
  bound: 'The admitted star\'s own Gaia source survives both gates and is no other record\'s.',
  rescued: 'The admitted star\'s candidates all failed a gate, and SIMBAD\'s witness under its TYC rescued one.',
  identified: IDENTIFIED,
} as const satisfies Record<LedAdditionOutcome, string>;

const LEAD_DESCRIPTIONS = {
  tyc: 'The highest-precedence source proposing the winner is the Gaia TYC cross-match.',
  hip: 'The highest-precedence source proposing the winner is the Gaia HIP cross-match.',
  cns5: 'The highest-precedence source proposing the winner is CNS5.',
  simbad: 'The winner rests on SIMBAD\'s cross-IDs alone.',
} as const satisfies Record<BindingSource, string>;

const PAIR_REVIEW_DESCRIPTIONS = {
  unwitnessed: 'the Gaia HIP cross-match names no source for the HIP, and HIP2\'s position falls on no entry or on more than one',
  no_entry_matches: 'no entry\'s Gaia TYC cross-match names the HIP\'s source',
  several_match: 'more than one entry\'s Gaia TYC cross-match names the HIP\'s source',
  gate_refused: 'one entry\'s Gaia TYC cross-match names the HIP\'s source, and the binding gates refuse that source for the moved record',
  simbad_refused: 'Gaia\'s cross-matches or HIP2\'s position name one entry, and SIMBAD\'s TYC-to-HD cross-identification names that entry by HDs the moved record does not ship',
} as const satisfies Record<PairReviewReason, string>;

const RETIRED_HELD_DESCRIPTIONS = {
  free: 'no other spine row carries it',
  held: 'another spine row already carries it',
} as const;

const PAIR_REVIEW_BRANCHES = {
  unwitnessed: 'merge.pair.review.unwitnessed',
  no_entry_matches: 'merge.pair.review.no-entry-matches',
  several_match: 'merge.pair.review.several-match',
  gate_refused: 'merge.pair.review.gate-refused',
  simbad_refused: 'merge.pair.review.simbad-refused-move',
} as const satisfies Record<PairReviewReason, string>;
type PairReviewBranch = (typeof PAIR_REVIEW_BRANCHES)[PairReviewReason];
type DerivedOnlyBranch = {
  [C in DerivedOnlyCell]:
    | `merge.derived-only.${C}.${'shipped' | 'queued'}`
    | `merge.derived-only.${C}.fills.${DerivedOnlyConfirm<C>}`
    | `merge.derived-only.${C}.moves.${DerivedOnlyMove<C>}`
    | `merge.derived-only.${C}.holder.${DiffersSettlement<C>}`;
}[DerivedOnlyCell] | 'merge.derived-only.gl.refused.cns5-other-star' | DerivedOnlyDisposedBranch;
const derivedOnlyDisposedBranch = (c: DisposedCell, basis: CellDispositionBasis) =>
  `merge.derived-only.${c}.${basis === 'undecided' ? 'undecided' : 'moves.disposed'}` as const;
type DerivedOnlyDisposedBranch = ReturnType<typeof derivedOnlyDisposedBranch>;
const derivedOnlyBranch = (c: DerivedOnlyCell, outcome: 'shipped' | 'queued'): DerivedOnlyBranch =>
  `merge.derived-only.${c}.${outcome}`;
const derivedOnlyRuleBranch = <C extends DerivedOnlyCell>(
  c: C, outcome: 'fills' | 'moves' | 'holder', rule: DiffersSettlement<C>,
): DerivedOnlyBranch => `merge.derived-only.${c}.${outcome}.${rule}` as DerivedOnlyBranch;
function derivedOnlyVerdictBranch(c: DerivedOnlyCell, v: DerivedOnlyVerdict): DerivedOnlyBranch {
  if ('disposed' in v) return derivedOnlyDisposedBranch(c as DisposedCell, v.disposed);
  if ('settled' in v) return derivedOnlyBranch(c, 'shipped');
  if ('fills' in v) return derivedOnlyRuleBranch(c, 'fills', v.fills);
  if ('holder' in v) return derivedOnlyRuleBranch(c, 'holder', v.holder);
  if ('moves' in v) return derivedOnlyRuleBranch(c, 'moves', v.moves);
  if ('refused' in v) return `merge.derived-only.gl.refused.${v.refused}`;
  return derivedOnlyBranch(c, 'queued');
}
type DiffersBranchOf<L> = L extends DiffersLink ? `merge.differs.${L['to']}.${L['from']}` : never;
type DiffersBranch = DiffersBranchOf<DiffersLink>;
const differsBranch = (l: DiffersLink): DiffersBranch => `merge.differs.${l.to}.${l.from}` as DiffersBranch;
type DiffersSettledBranch = {
  [K in DiffersLink['key']]: Extract<DiffersLink, { key: K }> extends infer L extends DiffersLink
    ? `merge.differs.${L['to']}.${L['from']}.${DiffersSettlement<L['to']>}` : never;
}[DiffersLink['key']];
const differsSettledBranch = <L extends DiffersLink>(l: L, s: DiffersSettlement<L['to']>): DiffersSettledBranch =>
  `${differsBranch(l)}.${s}` as DiffersSettledBranch;

const DIFFERS_SETTLEMENT_DESCRIPTIONS = {
  'close-pair-uncontested': 'the close-pair rule\'s two TYC witnesses agree, and one names the HD the record ships',
  'close-pair-refuse': 'the close-pair rule finds the record\'s Gaia source is another SIMBAD object than its TYC\'s, so the TYC cell is the crossed one and the HD stands',
  'v50-pair': 'V/50 pairs the shipped HR with the shipped HD',
  'cns5-source': 'CNS5\'s row for the record\'s own Gaia source names the shipped GJ',
  'cns5-hip': 'CNS5 has no row for the record\'s own Gaia source, and its row for the record\'s HIP names the shipped GJ',
} as const satisfies Record<DiffersSettlement, string>;

const derivedOnlyPrefix = (c: DerivedOnlyCell): string =>
  `A primary's own link puts a ${c} value on the spine row where the spine leaves the cell empty`;

const DERIVED_ONLY_CONFIRM_DESCRIPTIONS = {
  'close-pair-uncontested': 'the close-pair rule\'s two TYC witnesses for the record agree, and one names the value',
  'v50-pair': 'V/50 pairs the value with the record\'s shipped HD',
  'cns5-source': 'CNS5\'s row for the record\'s own Gaia source names the value',
  'cns5-hip': 'CNS5 has no row for the record\'s own Gaia source, and its row for the record\'s HIP names the value',
} as const satisfies Record<DerivedOnlyConfirm, string>;

const differsPrefix = (l: DiffersLink): string =>
  `A primary's own link from the spine row's ${l.from} fills its ${l.to} with values naming none the record answers to after the label merge, outside the pair rule`;

type DiffersQueuedBranch =`${DiffersBranch}.queued`;
const differsDisposedBranch = (l: DisposableLink, basis: CellDispositionBasis) =>
  `merge.differs.${l.to}.${l.from}.${basis === 'undecided' ? 'undecided' : 'disposed'}` as const;
type DiffersDisposedBranch = ReturnType<typeof differsDisposedBranch>;

const differsQueuedBranch = (l: DiffersLink): DiffersQueuedBranch => `${differsBranch(l)}.queued`;

const UNLINKED_DESCRIPTION = 'Neither the primaries\' own cross-references nor the Gaia and SIMBAD witnesses connect every identifier the spine row carries; only AT-HYG associates them.';

type UnlinkedQueuedBranch = `merge.unlinked.${KeyCell}.queued`;
type UnlinkedSettledBranch = { [C in KeyCell]: `merge.unlinked.${C}.${UnlinkedSettlement<C>}` }[KeyCell];
const unlinkedQueuedBranch = (c: KeyCell): UnlinkedQueuedBranch => `merge.unlinked.${c}.queued`;
const unlinkedSettledBranch = <C extends KeyCell>(c: C, s: UnlinkedSettlement<C>): UnlinkedSettledBranch =>
  `merge.unlinked.${c}.${s}` as UnlinkedSettledBranch;
const UNLINKED_STANDS_BRANCHES = {
  issuer_record: 'merge.unlinked.gl.disposed',
  blend: 'merge.unlinked.hip.blend',
} as const satisfies Record<UnlinkedStands[UnlinkedDisposedCell], string>;
const UNLINKED_LEAVES_BRANCHES = {
  'cns5-other-star': 'merge.unlinked.gl.leaves.cns5-other-star',
  disposed: 'merge.unlinked.gl.leaves.disposed',
} as const satisfies Record<UnlinkedLeaves['leaves'], string>;
type UnlinkedDecidedBranch =
  | (typeof UNLINKED_STANDS_BRANCHES)[keyof typeof UNLINKED_STANDS_BRANCHES]
  | (typeof UNLINKED_LEAVES_BRANCHES)[keyof typeof UNLINKED_LEAVES_BRANCHES];

const UNLINKED_SETTLEMENT_DESCRIPTIONS = {
  ...DIFFERS_SETTLEMENT_DESCRIPTIONS,
  'not-shipped': 'an earlier rule — the pair rule, the label merge or a label drop — already moved the spine\'s value off the record, and that rule\'s row is the decision',
  'v70a-position': 'V/70A\'s position for the shipped GJ, carried to the record\'s own Tycho-2 entry, lands inside the witness tolerance',
  'entry-relabelled': 'the record no longer ships the HD or HR the spine row carried, and ships in their place the Tycho-2 entry\'s own (IV/25\'s HD for the entry, V/50\'s HR for that HD), so it ships the entry\'s star under its own names',
} as const satisfies Record<UnlinkedSettlement, string>;

const unlinkedPrefix = (c: KeyCell): string =>
  `Neither the primaries' own cross-references nor the Gaia and SIMBAD witnesses connect the spine row's ${c} to its other identifiers; only AT-HYG associates them`;

type MergeBranch =
  | 'merge.pair.confirmed' | 'merge.pair.moves' | 'merge.pair.moves-record'
  | PairDisposedBranch
  | 'merge.pair.hip2.confirmed' | 'merge.pair.hip2.moves' | 'merge.pair.hip2.moves-record'
  | UnlinkedQueuedBranch | UnlinkedSettledBranch | UnlinkedDecidedBranch
  | 'merge.renumbered.gl.cns5-hip'
  | PairReviewBranch | DerivedOnlyBranch | DiffersQueuedBranch | DiffersSettledBranch | DiffersDisposedBranch;

const PAIR_DISPOSED_BRANCHES = {
  unnamed: {
    stays: 'merge.pair.disposed',
    entry: 'merge.pair.disposed',
    record: 'merge.pair.disposed-record',
    addition: 'merge.pair.disposed-addition',
  },
  named: {
    stays: 'merge.pair.disposed-named',
    entry: 'merge.pair.disposed-named',
    record: 'merge.pair.disposed-named-record',
    addition: 'merge.pair.disposed-named-addition',
  },
} as const satisfies Record<PairDisposedOwner, Record<PairDisposedTarget, string>>;
type PairDisposedBranch = (typeof PAIR_DISPOSED_BRANCHES)[PairDisposedOwner][PairDisposedTarget];
const PAIR_DISPOSED_DESCRIPTIONS = {
  unnamed: 'the pair rule names no owner, and a committed pair-review disposition',
  named: 'HIP2\'s position or Gaia\'s cross-matches name one entry, and a committed pair-review disposition decides in the rule\'s place: it',
} as const satisfies Record<PairDisposedOwner, string>;

const PAIR = 'Tycho-2 gives the spine row\'s HIP to two or more entries, and';
const PAIR_HIP2_FALLS = {
  confirmed: 'falls on the spine entry alone.',
  moves: 'falls on another entry alone, so the pair rule moves the record onto that entry.',
  'moves-record': 'falls on the entry another spine record sits on alone, so the pair rule moves the HIP onto that record.',
} as const;

/** The params of a merge code about one cell. */
const cellParams = (cell: KeyCell): ParamDeclarations => ({ cells: enumParam([cell]), derived: textParam(), evidence: textParam() });

/** Every merge code with the divergence it records and the merge-divergence.tsv kind it writes, if any: the one table the declarations and the ledger view read. */
const MERGE_BRANCHES: readonly {
  branch: MergeBranch;
  of: MergeDivergence['kind'];
  ledger: MergeDivergenceKind | null;
  description: string;
  params?: ParamDeclarations;
}[] = [
  ...KEY_CELLS.map((c) => ({
    branch: unlinkedQueuedBranch(c), of: 'unlinked' as const, ledger: 'unlinked' as const,
    description: `${unlinkedPrefix(c)}, and no rule settles the cell: it is queued for review and the shipped value stands.`,
  })),
  ...KEY_CELLS.flatMap((c) => (UNLINKED_SETTLEMENTS_BY_CELL[c] as readonly UnlinkedSettlement[]).map((s) => ({
    branch: unlinkedSettledBranch(c, s), of: 'unlinked' as const, ledger: null,
    description: `${unlinkedPrefix(c)}, and ${UNLINKED_SETTLEMENT_DESCRIPTIONS[s]}.`,
    params: cellParams(c),
  }))),
  {
    branch: UNLINKED_STANDS_BRANCHES.issuer_record, of: 'unlinked', ledger: null,
    description: `${unlinkedPrefix('gl')}, no rule settles the cell, and a disposition cites V/70A's own record of the star: the shipped value stands.`,
    params: cellParams('gl'),
  },
  {
    branch: UNLINKED_STANDS_BRANCHES.blend, of: 'unlinked', ledger: null,
    description: `${unlinkedPrefix('hip')}, and a disposition cites Hipparcos's measurement of the pair as one star: the number is the pair's, and stands on its primary.`,
    params: cellParams('hip'),
  },
  {
    branch: UNLINKED_LEAVES_BRANCHES['cns5-other-star'], of: 'unlinked', ledger: 'unlinked',
    description: `${unlinkedPrefix('gl')}, V/70A's position does not confirm it, and every CNS5 row for the number names another star: it leaves the record.`,
    params: cellParams('gl'),
  },
  {
    branch: UNLINKED_LEAVES_BRANCHES.disposed, of: 'unlinked', ledger: 'unlinked',
    description: `${unlinkedPrefix('gl')}, no rule settles the cell, and a disposition cites V/70A's own record of another star: it leaves the record, for the one that star is where the spine holds it.`,
    params: cellParams('gl'),
  },
  {
    branch: 'merge.pair.confirmed', of: 'pair-confirmed', ledger: null,
    description: `${PAIR} the HIP's Gaia source is the spine entry's own.`,
  },
  {
    branch: 'merge.pair.moves', of: 'pair-moves', ledger: null,
    description: `${PAIR} the HIP's Gaia source is another entry's, so the pair rule moves the record onto that entry.`,
  },
  {
    branch: 'merge.pair.moves-record', of: 'pair-moves', ledger: 'pair_moves',
    description: `${PAIR} the HIP's Gaia source is the entry another spine record sits on, so the pair rule moves the HIP onto that record.`,
  },
  ...([
    ['confirmed', 'pair-confirmed', null],
    ['moves', 'pair-moves', null],
    ['moves-record', 'pair-moves', 'pair_moves'],
  ] as const).map(([what, of, ledger]) => ({
    branch: `merge.pair.hip2.${what}` as const, of, ledger,
    description: `${PAIR} HIP2's position ${PAIR_HIP2_FALLS[what]}`,
    params: { cells: enumParam(['hip']), derived: textParam(), evidence: textParam() },
  })),
  ...PAIR_DISPOSED_OWNERS.flatMap((owner) => {
    const at = `${PAIR} ${PAIR_DISPOSED_DESCRIPTIONS[owner]}`;
    const branches = PAIR_DISPOSED_BRANCHES[owner];
    const params = { cells: enumParam(['hip']), derived: textParam(), evidence: enumParam(PAIR_DISPOSITION_BASES) };
    const newParams = owner === 'named' ? { params } : {};
    return [
      {
        branch: branches.entry, of: 'pair-disposed' as const, ledger: null,
        description: `${at} puts the HIP on the entry it names.`,
        ...newParams,
      },
      {
        branch: branches.record, of: 'pair-disposed' as const, ledger: 'pair_moves' as const,
        description: `${at} moves the HIP onto the entry another spine record sits on.`,
        ...newParams,
      },
      {
        branch: branches.addition, of: 'pair-disposed' as const, ledger: 'hip_leaves' as const,
        description: `${at} puts the HIP on an entry no spine record sits on, IV/25 giving the two entries HDs and none shared: the HIP leaves the record for that star's addition, and the record keeps its entry and labels.`,
        params,
      },
    ];
  }),
  ...PAIR_REVIEW_REASONS.map((r) => ({
    branch: PAIR_REVIEW_BRANCHES[r], of: 'pair-review' as const, ledger: null,
    description: `${PAIR} the pair rule names no owner: ${PAIR_REVIEW_DESCRIPTIONS[r]}.`,
  })),
  ...DERIVED_ONLY_CELLS.flatMap((c) => {
    const at = derivedOnlyPrefix(c);
    const confirms = DERIVED_ONLY_CONFIRMS_BY_CELL[c] as readonly DerivedOnlyConfirm[];
    return [
      {
        branch: derivedOnlyBranch(c, 'shipped'), of: 'derived-only' as const, ledger: null,
        description: `${at}, and the record already answers to the value after the label merge, whose row is the decision.`,
      },
      {
        branch: derivedOnlyBranch(c, 'queued'), of: 'derived-only' as const, ledger: 'derived_only' as const,
        description: `${at}, and no rule settles which record the value belongs to: it is queued for review and the shipped cells stand.`,
      },
      ...confirms.map((s) => ({
        branch: derivedOnlyRuleBranch(c, 'fills', s), of: 'derived-only' as const, ledger: null,
        description: `${at}; no other spine record ships it, and ${DERIVED_ONLY_CONFIRM_DESCRIPTIONS[s]}: the record takes the value.`,
        params: cellParams(c),
      })),
      ...(DERIVED_ONLY_MOVES_BY_CELL[c] as readonly DerivedOnlyMove[]).map((s) => ({
        branch: derivedOnlyRuleBranch(c, 'moves', s), of: 'derived-only' as const, ledger: 'derived_only' as const,
        description: `${at}; another spine record ships it, ${DERIVED_ONLY_CONFIRM_DESCRIPTIONS[s]}, and the rule does not stand by the other record: the value moves onto this record.`,
        params: cellParams(c),
      })),
      ...(DIFFERS_SETTLEMENTS_BY_CELL[c] as readonly DiffersSettlement[]).map((s) => ({
        branch: derivedOnlyRuleBranch(c, 'holder', s), of: 'derived-only' as const, ledger: null,
        description: `${at}; another spine record ships it, and for that record ${DIFFERS_SETTLEMENT_DESCRIPTIONS[s]}: it keeps the value.`,
        params: cellParams(c),
      })),
    ];
  }),
  ...DISPOSED_CELLS.flatMap((c) => [
    {
      branch: derivedOnlyDisposedBranch(c, 'issuer_record'), of: 'derived-only' as const, ledger: 'derived_only' as const,
      description: `${derivedOnlyPrefix(c)}; another spine record ships it, no rule settles which record it belongs to, and a disposition cites the issuing catalogue's own record of this star: the value moves onto this record.`,
      params: cellParams(c),
    },
    {
      branch: derivedOnlyDisposedBranch(c, 'undecided'), of: 'derived-only' as const, ledger: 'derived_only' as const,
      description: `${derivedOnlyPrefix(c)}, no rule settles which record it belongs to, and a disposition records that no measurement does either: the shipped cells stand until one does.`,
      params: cellParams(c),
    },
  ]),
  {
    branch: 'merge.derived-only.gl.refused.cns5-other-star', of: 'derived-only', ledger: null,
    description: `${derivedOnlyPrefix('gl')}, and CNS5 prints it on another row than the record's own, so the number is another star's: the shipped cells stand.`,
    params: cellParams('gl'),
  },
  {
    branch: 'merge.renumbered.gl.cns5-hip', of: 'renumbered', ledger: 'renumbered',
    description: 'The record ships a gl value, CNS5 has no row for its own Gaia source, and CNS5\'s row for its HIP names another number no other spine record ships: the record takes CNS5\'s.',
    params: cellParams('gl'),
  },
  ...DIFFERS_LINKS.map((l) => ({
    branch: differsQueuedBranch(l), of: 'differs' as const, ledger: 'differs' as const,
    description: `${differsPrefix(l)}, and no rule settles the cell: it is queued for review and the shipped value stands.`,
  })),
  ...DIFFERS_LINKS.filter(isDisposableLink).flatMap((l) => [
    {
      branch: differsDisposedBranch(l, 'issuer_record'), of: 'differs' as const, ledger: null,
      description: `${differsPrefix(l)}, no rule settles the cell, and a disposition cites the issuing catalogue's own record of the shipped value's star: the shipped value stands.`,
      params: cellParams(l.to),
    },
    {
      branch: differsDisposedBranch(l, 'undecided'), of: 'differs' as const, ledger: 'differs' as const,
      description: `${differsPrefix(l)}, no rule settles the cell, and a disposition records that no measurement does either: the shipped value stands until one does.`,
      params: cellParams(l.to),
    },
  ]),
  ...DIFFERS_LINKS.flatMap((l) => (DIFFERS_SETTLEMENTS_BY_CELL[l.to] as readonly DiffersSettlement[]).map((s) => ({
    branch: differsSettledBranch(l, s), of: 'differs' as const, ledger: null,
    description: `${differsPrefix(l)}, and ${DIFFERS_SETTLEMENT_DESCRIPTIONS[s]}: the shipped value stands.`,
    params: cellParams(l.to),
  }))),
];

/** The merge codes whose rows `merge-divergence.tsv` records as `kind`. */
export function mergeBranchesLedgeredAs(kind: MergeDivergenceKind): MergeBranch[] {
  return MERGE_BRANCHES.filter((d) => d.ledger === kind).map((d) => d.branch);
}

const MERGE_ADDED: Readonly<Record<MergeBranch, IsoDate>> = {
  'merge.unlinked.gl.disposed': '2026-12-30', 'merge.unlinked.hip.blend': '2026-12-30',
  'merge.unlinked.gl.leaves.cns5-other-star': '2026-12-30', 'merge.unlinked.gl.leaves.disposed': '2026-12-30',
  'merge.derived-only.hd.moves.disposed': '2026-12-30', 'merge.derived-only.hd.undecided': '2026-12-30',
  'merge.derived-only.gl.fills.cns5-hip': '2026-12-30', 'merge.derived-only.gl.holder.cns5-hip': '2026-12-30',
  'merge.derived-only.gl.moves.cns5-hip': '2026-12-30', 'merge.derived-only.gl.refused.cns5-other-star': '2026-12-30',
  'merge.differs.gl.hd.cns5-hip': '2026-12-30', 'merge.differs.gl.hip.cns5-hip': '2026-12-30',
  'merge.renumbered.gl.cns5-hip': '2026-12-30', 'merge.unlinked.gl.cns5-hip': '2026-12-30',
  'merge.derived-only.gl.fills.cns5-source': '2026-12-09', 'merge.derived-only.gl.holder.cns5-source': '2026-12-09',
  'merge.derived-only.gl.moves.cns5-source': '2026-12-09', 'merge.derived-only.gl.queued': '2026-12-09',
  'merge.derived-only.gl.shipped': '2026-12-09', 'merge.derived-only.hd.fills.close-pair-uncontested': '2026-12-09',
  'merge.derived-only.hd.holder.close-pair-refuse': '2026-12-09', 'merge.derived-only.hd.holder.close-pair-uncontested': '2026-12-09',
  'merge.derived-only.hd.queued': '2026-12-09', 'merge.derived-only.hd.shipped': '2026-12-09', 'merge.derived-only.hip.queued': '2026-12-09',
  'merge.derived-only.hip.shipped': '2026-12-09', 'merge.derived-only.hr.fills.v50-pair': '2026-12-09',
  'merge.derived-only.hr.holder.v50-pair': '2026-12-09', 'merge.derived-only.hr.moves.v50-pair': '2026-12-09',
  'merge.derived-only.hr.queued': '2026-12-09', 'merge.derived-only.hr.shipped': '2026-12-09', 'merge.differs.gl.hd.cns5-source': '2026-11-16',
  'merge.differs.gl.hd.queued': '2026-11-16', 'merge.differs.gl.hip.cns5-source': '2026-11-16', 'merge.differs.gl.hip.queued': '2026-11-16',
  'merge.differs.hd.hip.close-pair-refuse': '2026-11-16', 'merge.differs.hd.hip.close-pair-uncontested': '2026-11-16',
  'merge.differs.hd.hip.disposed': '2026-12-30', 'merge.differs.hd.hip.undecided': '2026-12-30',
  'merge.differs.hd.tyc.disposed': '2026-12-30', 'merge.differs.hd.tyc.undecided': '2026-12-30',
  'merge.differs.hd.hip.queued': '2026-11-16', 'merge.differs.hd.tyc.close-pair-refuse': '2026-11-16',
  'merge.differs.hd.tyc.close-pair-uncontested': '2026-11-16', 'merge.differs.hd.tyc.queued': '2026-11-16',
  'merge.differs.hip.tyc.queued': '2026-11-16', 'merge.differs.hr.hd.queued': '2026-11-16', 'merge.differs.hr.hd.v50-pair': '2026-11-16',
  'merge.pair.confirmed': '2026-11-14', 'merge.pair.disposed': '2026-11-16', 'merge.pair.disposed-addition': '2026-12-13',
  'merge.pair.disposed-named': '2026-12-26', 'merge.pair.disposed-named-addition': '2026-12-26', 'merge.pair.disposed-named-record': '2026-12-26',
  'merge.pair.disposed-record': '2026-11-16', 'merge.pair.hip2.confirmed': '2026-12-26', 'merge.pair.hip2.moves': '2026-12-26',
  'merge.pair.hip2.moves-record': '2026-12-26', 'merge.pair.moves': '2026-11-14', 'merge.pair.moves-record': '2026-11-16',
  'merge.pair.review.gate-refused': '2026-11-16', 'merge.pair.review.no-entry-matches': '2026-11-14',
  'merge.pair.review.several-match': '2026-11-14', 'merge.pair.review.simbad-refused-move': '2026-11-18',
  'merge.pair.review.unwitnessed': '2026-11-18', 'merge.unlinked.gl.cns5-source': '2026-11-17', 'merge.unlinked.gl.not-shipped': '2026-11-17',
  'merge.unlinked.gl.queued': '2026-11-17', 'merge.unlinked.gl.v70a-position': '2026-11-17', 'merge.unlinked.hd.close-pair-refuse': '2026-11-17',
  'merge.unlinked.hd.close-pair-uncontested': '2026-11-17', 'merge.unlinked.hd.not-shipped': '2026-11-17', 'merge.unlinked.hd.queued': '2026-11-17',
  'merge.unlinked.hip.not-shipped': '2026-11-17', 'merge.unlinked.hip.queued': '2026-11-17', 'merge.unlinked.hr.not-shipped': '2026-11-17',
  'merge.unlinked.hr.queued': '2026-11-17', 'merge.unlinked.hr.v50-pair': '2026-11-17', 'merge.unlinked.tyc.entry-relabelled': '2026-12-13',
  'merge.unlinked.tyc.not-shipped': '2026-11-17', 'merge.unlinked.tyc.queued': '2026-11-17',
};

const MERGE_CODES = Object.fromEntries(MERGE_BRANCHES.map(({ branch, description, params }) => {
  const code = outcomeCode(MERGE_ADDED[branch], description);
  return [branch, params === undefined ? code : withParams(code, params)];
})) as Record<MergeBranch, CodeDeclaration<typeof LIVE>>;

const RETIRED_PAIR_POSITION_ADDED: Readonly<Record<keyof typeof PAIR_HIP2_FALLS, IsoDate>> = {
  confirmed: '2026-11-18', moves: '2026-11-18', 'moves-record': '2026-11-18',
};

const RETIRED_DERIVED_ONLY_ADDED: Readonly<Record<DerivedOnlyCell, Readonly<Record<'free' | 'held', IsoDate>>>> = {
  hip: { free: '2026-11-14', held: '2026-11-14' },
  hd: { free: '2026-11-14', held: '2026-11-14' },
  hr: { free: '2026-11-14', held: '2026-11-14' },
  gl: { free: '2026-11-14', held: '2026-11-14' },
};

const RETIRED_DERIVED_ONLY_CODES = Object.fromEntries(DERIVED_ONLY_CELLS.flatMap((c) => (['free', 'held'] as const).map((h) => [
  `merge.derived-only.${c}.${h}`,
  outcomeCode(RETIRED_DERIVED_ONLY_ADDED[c][h], `A primary's own link puts a ${c} value on the spine row where the spine leaves the cell empty; ${RETIRED_HELD_DESCRIPTIONS[h]}.`, 'none', retired('2026-12-09')),
]))) as Record<`merge.derived-only.${DerivedOnlyCell}.${'free' | 'held'}`, CodeDeclaration<Retired>>;

const RETIRED_DIFFERS_ADDED: Readonly<Record<DiffersLink['key'], IsoDate>> = {
  'hip<tyc': '2026-11-14', 'hd<tyc': '2026-11-14', 'hd<hip': '2026-11-14', 'hr<hd': '2026-11-14', 'gl<hip': '2026-11-14', 'gl<hd': '2026-11-14',
};

const RETIRED_DIFFERS_CODES = Object.fromEntries(DIFFERS_LINKS.map((l) => [
  differsBranch(l),
  outcomeCode(RETIRED_DIFFERS_ADDED[l.key], `A primary's own link from the spine row's ${l.from} fills its ${l.to} with values that leave out the spine's, outside the pair rule.`, 'none', retired('2026-11-16')),
])) as Record<DiffersBranch, CodeDeclaration<Retired>>;

function ledCodes<P extends string, O extends string, S extends BindingSource>(
  prefix: P, added: Readonly<Record<O, Readonly<Record<S, IsoDate>>>>, descriptions: Readonly<Record<O, string>>, leads: readonly S[],
): Record<`${P}.${O}.${S}`, CodeDeclaration<typeof LIVE>> {
  return Object.fromEntries((Object.entries(descriptions) as [O, string][]).flatMap(([outcome, d]) => leads.map(
    (lead) => [`${prefix}.${outcome}.${lead}`, outcomeCode(added[outcome][lead], `${d} ${LEAD_DESCRIPTIONS[lead]}`)],
  ))) as Record<`${P}.${O}.${S}`, CodeDeclaration<typeof LIVE>>;
}

export const MEMBERSHIP_CODES = stageCodes(MEMBERSHIP_LINEAGE.stage, {
  'admit.spine': outcomeCode('2026-10-29', ADMIT_DESCRIPTIONS.spine, 'none', retired('2026-11-12')),
  ...classCodes('admit.spine', {
    crosswalk_gated: '2026-11-12', simbad_corroborated: '2026-11-12', reviewed: '2026-11-12', position_witnessed: '2026-12-29', none: '2026-11-12',
  }, ADMIT_DESCRIPTIONS.spine, SPINE_BINDING_CLASSES),
  ...retiredPositionCode('admit.spine', '2026-11-18', ADMIT_DESCRIPTIONS.spine),
  fold: outcomeCode('2026-10-29', 'Review found the spine row duplicates another spine row; it folds onto that row and its SID merges into the survivor\'s.', 'merge'),
  'admit.hd-link-gap': outcomeCode('2026-10-29', ADMIT_DESCRIPTIONS['admitted:hd_link_gap'], 'none', retired('2026-11-12')),
  'admit.hd-omitted': outcomeCode('2026-10-29', ADMIT_DESCRIPTIONS['admitted:hd_omitted'], 'none', retired('2026-11-12')),
  'admit.hip-omitted': outcomeCode('2026-10-29', ADMIT_DESCRIPTIONS['admitted:hip_omitted'], 'none', retired('2026-11-12')),
  'admit.cns5-census': outcomeCode('2026-10-29', ADMIT_DESCRIPTIONS['admitted:cns5_census'], 'none', retired('2026-11-12')),
  ...classCodes('admit.hd-link-gap', {
    crosswalk_gated: '2026-11-12', simbad_corroborated: '2026-11-12', position_witnessed: '2026-12-29', none: '2026-11-12',
  }, ADMIT_DESCRIPTIONS['admitted:hd_link_gap'], ADDITION_BINDING_CLASSES),
  ...retiredPositionCode('admit.hd-link-gap', '2026-11-18', ADMIT_DESCRIPTIONS['admitted:hd_link_gap']),
  ...classCodes('admit.hd-omitted', {
    crosswalk_gated: '2026-11-12', simbad_corroborated: '2026-11-12', position_witnessed: '2026-12-29', none: '2026-11-12',
  }, ADMIT_DESCRIPTIONS['admitted:hd_omitted'], ADDITION_BINDING_CLASSES),
  ...retiredPositionCode('admit.hd-omitted', '2026-11-18', ADMIT_DESCRIPTIONS['admitted:hd_omitted']),
  ...classCodes('admit.hip-omitted', {
    crosswalk_gated: '2026-11-12', simbad_corroborated: '2026-11-12', position_witnessed: '2026-12-29', none: '2026-11-12',
  }, ADMIT_DESCRIPTIONS['admitted:hip_omitted'], ADDITION_BINDING_CLASSES),
  ...retiredPositionCode('admit.hip-omitted', '2026-11-18', ADMIT_DESCRIPTIONS['admitted:hip_omitted']),
  ...classCodes('admit.cns5-census', {
    crosswalk_gated: '2026-11-12', simbad_corroborated: '2026-11-12', position_witnessed: '2026-12-29', none: '2026-11-12',
  }, ADMIT_DESCRIPTIONS['admitted:cns5_census'], ADDITION_BINDING_CLASSES),
  ...retiredPositionCode('admit.cns5-census', '2026-11-18', ADMIT_DESCRIPTIONS['admitted:cns5_census']),
  component: outcomeCode('2026-10-29', 'Every designation the primaries give this star already names another record, so it is ledgered onto that record instead of admitted.'),
  'admit.magnitude': outcomeCode('2026-10-29', ADMIT_MAGNITUDE, 'none', retired('2026-11-12')),
  'admit.magnitude.no-own-candidate': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} No primaries row weighed it as a binding candidate.`),
  'admit.magnitude.refused-mag': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} A primaries row's derivation weighed it, and the magnitude gate refused it.`),
  'admit.magnitude.refused-sibling': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} A primaries row's derivation weighed it, and the sibling gate refused it.`),
  'admit.magnitude.withheld': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} A primaries row's derivation won it, and the row was withheld from it.`),
  'admit.magnitude.runner-up': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} A primaries row's derivation passed it, and a higher-ranked candidate won.`),
  'admit.magnitude.component': outcomeCode('2026-11-12', `${ADMIT_MAGNITUDE} A primaries row's derivation won it, and review names it the other star of the row's pair.`),
  'binding.bound': outcomeCode('2026-10-29', SPINE_LED_DESCRIPTIONS.bound, 'none', retired('2026-11-12')),
  'binding.rescued': outcomeCode('2026-10-29', SPINE_LED_DESCRIPTIONS.rescued, 'none', retired('2026-11-12')),
  'binding.contested': outcomeCode('2026-10-29', SPINE_LED_DESCRIPTIONS.contested, 'none', retired('2026-11-12')),
  ...ledCodes('binding', {
    bound: { tyc: '2026-11-12', hip: '2026-11-12', cns5: '2026-11-12', simbad: '2026-11-12' },
    rescued: { tyc: '2026-11-12', hip: '2026-11-12', cns5: '2026-11-12', simbad: '2026-11-12' },
    identified: { tyc: '2026-11-17', hip: '2026-11-17', cns5: '2026-11-17', simbad: '2026-11-17' },
  }, {
    bound: SPINE_LED_DESCRIPTIONS.bound, rescued: SPINE_LED_DESCRIPTIONS.rescued, identified: SPINE_LED_DESCRIPTIONS.identified,
  }, BINDING_SOURCES),
  'binding.unconfirmed': outcomeCode('2026-11-17', UNCONFIRMED),
  'binding.identity-witness': outcomeCode('2026-11-17', IDENTITY_WITNESS),
  'binding.sibling-measured': withParams(outcomeCode('2026-12-26', SIBLING_MEASURED, 'none', retired('2026-12-29')), { source_id: textParam() }),
  'binding.sibling-overruled': withParams(outcomeCode('2026-12-29', SIBLING_OVERRULED, 'none', retired('2026-12-30')), { source_id: textParam() }),
  'binding.sibling-overruled-by-position': withParams(outcomeCode('2026-12-30', `${SIBLING_OVERRULED_BY_POSITION} ${MET}`), { source_id: textParam() }),
  'binding.placed': withParams(outcomeCode('2026-12-29', PLACED, 'none', retired('2026-12-30')), PLACED_PARAMS),
  'binding.position-placed': withParams(outcomeCode('2026-12-30', `${PLACED} ${MET}`), PLACED_PARAMS),
  'binding.placement': withParams(outcomeCode('2026-12-29', PLACEMENT, 'none', retired('2026-12-30')), PLACEMENT_PARAMS),
  'binding.position-placement': withParams(outcomeCode('2026-12-30', `${PLACEMENT} ${MET}`), PLACEMENT_PARAMS),
  'binding.placement-refused': withParams(outcomeCode('2026-12-29', PLACEMENT_REFUSED, 'none', retired('2026-12-30')), PLACEMENT_REFUSED_PARAMS),
  'binding.position-placement-refused': withParams(outcomeCode('2026-12-30', `${PLACEMENT_REFUSED} ${MET}`), PLACEMENT_REFUSED_PARAMS),
  'binding.positioned': outcomeCode('2026-11-18', POSITIONED, 'none', retired('2026-12-29')),
  'binding.position-bound': withParams(outcomeCode('2026-12-29', POSITION_BOUND, 'none', retired('2026-12-30')), PLACED_PARAMS),
  'binding.position-nearest': withParams(outcomeCode('2026-12-30', `${POSITION_NEAREST} ${MET}`), PLACED_PARAMS),
  'binding.position-witness': outcomeCode('2026-11-18', POSITION_WITNESS, 'none', retired('2026-12-30')),
  'binding.position-nearest-witness': withParams(outcomeCode('2026-12-30', `${POSITION_NEAREST_WITNESS} ${MET}`), POSITION_NEAREST_PARAMS),
  'binding.position-disputed': outcomeCode('2026-11-18', POSITION_DISPUTED),
  ...ledCodes('binding', { contested: { tyc: '2026-11-12', hip: '2026-11-12', cns5: '2026-11-12' } }, { contested: SPINE_LED_DESCRIPTIONS.contested }, CONTESTED_LEADS),
  'binding.refused': outcomeCode('2026-10-29', 'No Gaia source survives the binding gates; the record ships unbound.'),
  'binding.collision': outcomeCode('2026-10-29', 'Another spine row derives the same Gaia source, so both are withheld and queued for review.'),
  'binding.sol': outcomeCode('2026-10-29', 'The Sun takes no Gaia binding.'),
  'binding.gate-mag': refusalCode('2026-10-29', 'A binding candidate refused because its Gaia G is more than a magnitude fainter than the record\'s printed V.'),
  'binding.gate-sibling': refusalCode('2026-10-29', 'A binding candidate refused because SIMBAD gives that Gaia source to a different component of the record\'s system.'),
  'binding.runner-up': refusalCode('2026-10-29', 'A binding candidate that passed both gates but lost to a higher-ranked one.'),
  'binding.consensus': outcomeCode('2026-11-12', 'The record ships the derived winner, and two or more sources proposed it.'),
  'binding.ungateable': outcomeCode('2026-11-12', 'The record reached a binding candidate with no printed V under any tier, so only the sibling gate weighs its candidates.'),
  'binding.weighed-null-g': outcomeCode('2026-11-12', 'A binding candidate weighed on an astrometry row publishing no Gaia G, so the magnitude gate passed it unweighed.'),
  'binding.ships-none': outcomeCode('2026-11-12', 'The spine row ships no Gaia source, so no classic-ID overlay entry can reach its labels.'),
  'overlay.bright.entry': outcomeCode('2026-11-12', `The spine row is at V <= ${BRIGHT_TIER_MAG_CEILING}, and the classic-ID overlay has a row for the source it ships.`),
  'overlay.bright.no-entry': outcomeCode('2026-11-12', `The spine row is at V <= ${BRIGHT_TIER_MAG_CEILING}, and the classic-ID overlay has no row for the source it ships, or it ships none.`),
  'binding.unweighed-no-pulled-row': outcomeCode('2026-11-01', 'A binding candidate the magnitude gate passed unweighed, because the astrometry pull holds no row for it.'),
  'disposition.derived': outcomeCode('2026-10-29', DISPOSITION_DESCRIPTIONS.derived, 'none', retired('2026-11-12')),
  'disposition.other': outcomeCode('2026-10-29', DISPOSITION_DESCRIPTIONS.other, 'none', retired('2026-11-12')),
  'disposition.none': outcomeCode('2026-10-29', DISPOSITION_DESCRIPTIONS.none, 'none', retired('2026-11-12')),
  'disposition.asserted': outcomeCode('2026-11-12', 'A committed review disposition keeps a Gaia source no committed source proposes, on its stated basis alone.'),
  'disposition.derived.queued': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.derived} ${DISPOSITION_QUEUE_DESCRIPTIONS.queued}`),
  'disposition.derived.settled': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.derived} ${DISPOSITION_QUEUE_DESCRIPTIONS.settled}`),
  'disposition.other.queued': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.other} ${DISPOSITION_QUEUE_DESCRIPTIONS.queued}`),
  'disposition.other.settled': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.other} ${DISPOSITION_QUEUE_DESCRIPTIONS.settled}`),
  'disposition.none.queued': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.none} ${DISPOSITION_QUEUE_DESCRIPTIONS.queued}`),
  'disposition.none.settled': outcomeCode('2026-11-12', `${DISPOSITION_DESCRIPTIONS.none} ${DISPOSITION_QUEUE_DESCRIPTIONS.settled}`),
  'addition-binding.bound': outcomeCode('2026-10-29', ADDITION_LED_DESCRIPTIONS.bound, 'none', retired('2026-11-12')),
  'addition-binding.rescued': outcomeCode('2026-10-29', ADDITION_LED_DESCRIPTIONS.rescued, 'none', retired('2026-11-12')),
  ...ledCodes('addition-binding', {
    bound: { tyc: '2026-11-12', hip: '2026-11-12', cns5: '2026-11-12', simbad: '2026-11-12' },
    rescued: { tyc: '2026-11-12', hip: '2026-11-12', cns5: '2026-11-12', simbad: '2026-11-12' },
    identified: { tyc: '2026-11-17', hip: '2026-11-17', cns5: '2026-11-17', simbad: '2026-11-17' },
  }, ADDITION_GROUP_LED_DESCRIPTIONS, BINDING_SOURCES),
  'addition-binding.on-spine': outcomeCode('2026-10-29', 'The admitted star\'s Gaia source is a spine record\'s, so the star ships unbound.'),
  'addition-binding.shared': outcomeCode('2026-10-29', 'Two admitted stars reach the same Gaia source, so neither takes it.'),
  'addition-binding.refused': outcomeCode('2026-10-29', 'Every Gaia candidate of the admitted star failed a binding gate.'),
  'addition-binding.no-candidate': outcomeCode('2026-10-29', 'No catalogue proposes a Gaia source for the admitted star.'),
  'addition-binding.unconfirmed': outcomeCode('2026-11-17', UNCONFIRMED),
  'addition-binding.identity-witness': outcomeCode('2026-11-17', IDENTITY_WITNESS),
  'addition-binding.sibling-measured': withParams(outcomeCode('2026-12-26', SIBLING_MEASURED, 'none', retired('2026-12-29')), { source_id: textParam() }),
  'addition-binding.sibling-overruled': withParams(outcomeCode('2026-12-29', SIBLING_OVERRULED, 'none', retired('2026-12-30')), { source_id: textParam() }),
  'addition-binding.sibling-overruled-by-position': withParams(outcomeCode('2026-12-30', `${SIBLING_OVERRULED_BY_POSITION} ${MET}`), { source_id: textParam() }),
  'addition-binding.placed': withParams(outcomeCode('2026-12-29', PLACED, 'none', retired('2026-12-30')), ADDITION_PLACED_PARAMS),
  'addition-binding.position-placed': withParams(outcomeCode('2026-12-30', `${PLACED} ${MET}`), ADDITION_PLACED_PARAMS),
  'addition-binding.placement': withParams(outcomeCode('2026-12-29', PLACEMENT, 'none', retired('2026-12-30')), PLACEMENT_PARAMS),
  'addition-binding.position-placement': withParams(outcomeCode('2026-12-30', `${PLACEMENT} ${MET}`), PLACEMENT_PARAMS),
  'addition-binding.placement-refused': withParams(outcomeCode('2026-12-29', PLACEMENT_REFUSED, 'none', retired('2026-12-30')), PLACEMENT_REFUSED_PARAMS),
  'addition-binding.position-placement-refused': withParams(outcomeCode('2026-12-30', `${PLACEMENT_REFUSED} ${MET}`), PLACEMENT_REFUSED_PARAMS),
  'addition-binding.positioned': outcomeCode('2026-11-18', POSITIONED, 'none', retired('2026-12-29')),
  'addition-binding.position-bound': withParams(outcomeCode('2026-12-29', POSITION_BOUND, 'none', retired('2026-12-30')), ADDITION_PLACED_PARAMS),
  'addition-binding.position-nearest': withParams(outcomeCode('2026-12-30', `${POSITION_NEAREST} ${MET}`), ADDITION_PLACED_PARAMS),
  'addition-binding.position-witness': outcomeCode('2026-11-18', POSITION_WITNESS, 'none', retired('2026-12-30')),
  'addition-binding.position-nearest-witness': withParams(outcomeCode('2026-12-30', `${POSITION_NEAREST_WITNESS} ${MET}`), POSITION_NEAREST_PARAMS),
  'addition-binding.position-disputed': outcomeCode('2026-11-18', POSITION_DISPUTED),
  'addition-binding.contested': outcomeCode('2026-11-12', 'The addition group binds its winner, and a runner-up also passed both gates; precedence chose it.'),
  'addition-binding.route-disagree': outcomeCode('2026-11-12', 'The addition group\'s TYC route and HIP route propose different Gaia sources.'),
  'addition.blocked-designation': outcomeCode('2026-11-12', 'The admitted star ships without a designation its primaries publish, because another record answers to it.'),
  'addition-binding.gate-mag': refusalCode('2026-11-12', 'An addition group\'s binding candidate refused because its Gaia G is more than a magnitude fainter than the group\'s printed V.'),
  'addition-binding.gate-sibling': refusalCode('2026-11-12', 'An addition group\'s binding candidate refused because SIMBAD gives that Gaia source to a different component of the group\'s system.'),
  'addition-binding.runner-up': refusalCode('2026-11-12', 'An addition group\'s binding candidate that passed both gates but lost to a higher-ranked one.'),
  ...RETIRED_LABEL_CODES,
  ...LABEL_CODES,
  'unattested.hip': outcomeCode('2026-11-12', 'The record ships a HIP no primary attests for it.'),
  'unattested.hr': outcomeCode('2026-11-12', 'The record ships an HR number no primary attests for it.'),
  'unattested.bayer': outcomeCode('2026-11-12', 'The record ships a Bayer designation no primary attests for it.', 'none', retired('2026-11-16')),
  'unattested.gl': outcomeCode('2026-11-12', 'The record ships a GJ designation no primary attests for it.'),
  'unattested.proper': outcomeCode('2026-11-12', 'The record ships a proper name no primary publishes; its disposition is the IAU-WGSN authority\'s.', 'none', retired('2026-12-30')),
  'label-drop.flamsteed-unattested': outcomeCode('2026-10-29', 'No primary publishes this Flamsteed number for the star, so it leaves the record.'),
  'label-drop.hd-unattested': outcomeCode('2026-10-29', 'No HD primary publishes this HD number for the star, so it leaves the record.'),
  'label-drop.hd-other-hip': outcomeCode('2026-11-17', 'I/239 prints no HD for the record\'s HIP, and I/239 and SIMBAD both give this HD to another HIP whose spine record ships it, so it leaves the record.'),
  'label-drop.not-taken.hd-simbad-silent': outcomeCode('2026-11-17', 'I/239 prints no HD for the record\'s HIP and gives this HD to another HIP whose spine record ships it, but SIMBAD\'s identifier pull holds no object for that HIP, so the HD stays.'),
  ...MERGE_CODES,
  'merge.unlinked': outcomeCode('2026-11-14', UNLINKED_DESCRIPTION, 'none', retired('2026-11-17')),
  ...Object.fromEntries((Object.keys(PAIR_HIP2_FALLS) as (keyof typeof PAIR_HIP2_FALLS)[]).map((what) => [
    `merge.pair.position.${what}`,
    outcomeCode(
      RETIRED_PAIR_POSITION_ADDED[what],
      `${PAIR} Gaia cross-matches the HIP to no source, and HIP2's position ${PAIR_HIP2_FALLS[what]}`, 'none', retired('2026-12-26'),
    ),
  ])),
  'merge.pair.review.no-hip-source': outcomeCode('2026-11-14', `${PAIR} the pair rule names no owner: the Gaia HIP cross-match names no source for the HIP.`, 'none', retired('2026-11-18')),
  'merge.pair.review.simbad-refused': outcomeCode('2026-11-16', `${PAIR} the pair rule names no owner: one entry's Gaia TYC cross-match names the HIP's source, and SIMBAD's TYC-to-HD cross-identification names that entry by HDs the moved record does not ship.`, 'none', retired('2026-11-18')),
  ...RETIRED_DIFFERS_CODES,
  ...RETIRED_DERIVED_ONLY_CODES,
});


export type BindingReviewCells = Omit<BindingReviewRow, 'verdict'>;

export type MembershipOutcome =
  | { readonly kind: 'admit-spine'; readonly binding: PrimariesBindingClass }
  | { readonly kind: 'fold'; readonly survivor: string }
  | {
    readonly kind: 'admit-addition';
    readonly reason: AdditionReason;
    readonly binding: AdditionBindingClass;
    readonly members: readonly string[];
  }
  | { readonly kind: 'component'; readonly designation: string; readonly members: readonly string[] }
  | { readonly kind: 'admit-magnitude'; readonly ownCandidate: OwnCandidate | null }
  | ({
    readonly kind: 'spine-binding';
    readonly sourceId: string;
    readonly via: string;
    readonly sourceLetters: string;
    readonly hipLetters: string;
  } & Led<SettledBindingOutcome, LedSpineOutcome & SettledBindingOutcome>)
  | ({
    readonly kind: 'spine-binding-queued';
    readonly review: BindingReviewCells;
    readonly sourceLetters: string;
    readonly hipLetters: string;
  } & Led<QueuedBindingOutcome, LedSpineOutcome & QueuedBindingOutcome, ContestedLead>)
  | {
    readonly kind: 'identity-queued';
    readonly subject: RefusalSubject;
    readonly review: BindingReviewCells;
    readonly sourceLetters: string;
    readonly hipLetters: string;
  }
  | {
    readonly kind: 'identity-witness';
    readonly subject: RefusalSubject;
    readonly sourceId: string;
    readonly separationArcsec: number | null;
    readonly gMag: number | null;
    readonly vMag: number | null;
  }
  | { readonly kind: 'sibling-overruled'; readonly subject: RefusalSubject; readonly sourceId: string }
  | {
    readonly kind: 'placement';
    readonly subject: RefusalSubject;
    readonly sourceId: string;
    readonly separationArcsec: number;
    readonly gMag: number | null;
    readonly vMag: number | null;
    readonly over: string | null;
    readonly refused: GateReason | null;
  }
  | {
    readonly kind: 'position-witness';
    readonly subject: RefusalSubject;
    readonly sourceId: string;
    readonly separationArcsec: number;
    readonly gMag: number;
    readonly vMag: number | null;
    readonly others: number;
    readonly disputedBy: string | null;
  }
  | {
    readonly kind: 'candidate-refused';
    readonly subject: RefusalSubject;
    readonly refusal: CandidateRefusal;
    readonly sourceId: string;
    readonly via: string;
  }
  | {
    readonly kind: 'candidate-unweighed';
    readonly sourceId: string;
    readonly via: string;
    readonly items: readonly string[];
  }
  | {
    readonly kind: 'disposition';
    readonly outcome: BindingDisposition;
    readonly queue: DispositionQueue;
    readonly keep: string;
    readonly basis: string;
    readonly review: BindingReviewCells;
  }
  | ({
    readonly kind: 'addition-binding';
    readonly sourceId: string;
    readonly via: string;
  } & Led<AdditionBindingOutcome, LedAdditionOutcome>)
  | { readonly kind: 'consensus' }
  | { readonly kind: 'ungateable' }
  | { readonly kind: 'weighed-null-g'; readonly sourceId: string; readonly via: string }
  | { readonly kind: 'asserted'; readonly keep: string; readonly basis: string }
  | { readonly kind: 'ships-none' }
  | { readonly kind: 'bright'; readonly overlayEntry: boolean }
  | { readonly kind: 'unattested'; readonly cell: UnattestedCell; readonly value: string }
  | {
    readonly kind: 'addition-contested';
    /** A passing runner-up, or Gaia's HIP cross-match naming another source than the position witness's. */
    readonly by: 'runner-up' | 'position';
    readonly review: BindingReviewCells;
    readonly sourceLetters: string;
    readonly hipLetters: string;
  }
  | { readonly kind: 'route-disagree'; readonly tycSourceId: string; readonly hipSourceId: string }
  | { readonly kind: 'blocked-designation'; readonly designations: readonly string[] }
  | { readonly kind: 'merge'; readonly divergence: MergeDivergence }
  | { readonly kind: 'label-flip'; readonly flip: Omit<LabelFlip, 'sourceId'> }
  | {
    readonly kind: 'label-drop';
    readonly reason: LabelDropReason;
    readonly cell: LabelDropCell;
    readonly value: string;
  }
  | { readonly kind: 'hd-other-hip-simbad-silent'; readonly value: string };

export interface KeyedOutcome {
  readonly key: string;
  readonly outcome: MembershipOutcome;
}

type Branch = Parameters<typeof MEMBERSHIP_CODES.code>[0];

/** The codes of the rows that admit a record into the manifest: what a new SID's mint event carries. */
const SPINE_ADMISSION = SPINE_BINDING_CLASSES.map(spineAdmitBranch);
const additionAdmission = (r: AdditionReason) => ADDITION_BINDING_CLASSES.map((c) => additionAdmitBranch(r, c));
const MAGNITUDE_ADMISSION = ['admit.magnitude.no-own-candidate', ...Object.values(OWN_CANDIDATE_BRANCHES)] as const;

export const MEMBERSHIP_ADMISSION_CODES: ReadonlySet<string> = new Set(
  ([...SPINE_ADMISSION, ...ADDITION_REASONS.flatMap(additionAdmission), ...MAGNITUDE_ADMISSION] satisfies readonly Branch[])
    .map((b) => MEMBERSHIP_CODES.code(b)),
);

type Letters = { source_letters: string; hip_letters: string };
type Candidate = { source_id: string; via: string };

/** Each code's params, the one declaration its writer and its views share. */
type ParamsOf<B extends Branch> =
  B extends 'component' ? { designation: string }
  : B extends QueuedBranch ? BindingReviewCells & Letters
  : B extends 'binding.identity-witness' | 'addition-binding.identity-witness' ? { source_id: string; separation_arcsec: string; g_mag: string; v_mag: string }
  : B extends `${'binding' | 'addition-binding'}.sibling-overruled-by-position` ? { source_id: string }
  : B extends `${'binding' | 'addition-binding'}.position-placement` ? ParamValues<typeof PLACEMENT_PARAMS>
  : B extends `${'binding' | 'addition-binding'}.position-placement-refused` ? ParamValues<typeof PLACEMENT_REFUSED_PARAMS>
  : B extends `${'binding' | 'addition-binding'}.position-nearest-witness` ? ParamValues<typeof POSITION_NEAREST_PARAMS>
  : B extends `binding.${'bound' | 'rescued' | 'identified'}.${BindingSource}` | `binding.${SettledBindingOutcome}` ? { derived_source_id: string; derived_via: string } & Letters
  : B extends RefusalBranch | 'binding.unweighed-no-pulled-row' | 'binding.weighed-null-g' ? Candidate
  : B extends 'disposition.asserted' ? { keep_source_id: string; basis: string }
  : B extends DispositionBranch ? BindingReviewCells & { keep_source_id: string; basis: string }
  : B extends 'addition-binding.route-disagree' ? { tyc_source_id: string; hip_source_id: string }
  : B extends 'addition.blocked-designation' ? { designations: string }
  : B extends `addition-binding.${string}` ? Candidate
  : B extends `label-drop.${string}` ? { cell: string; value: string }
  : B extends `unattested.${UnattestedCell}` ? { value: string }
  : B extends MergeBranch ? Pick<MergeDivergenceRow, 'cells' | 'derived' | 'evidence'>
  : B extends LabelBranch ? Pick<LabelFlip, 'label' | 'spine' | 'overlay' | 'applied'>
  : Record<string, never>;

function membershipInvariant<B extends Branch>(
  branch: B, holds: string, allows: (params: ParamsOf<B>) => boolean,
): LineageInvariant {
  return lineageInvariant(MEMBERSHIP_CODES, branch, holds, (p) => allows(p as ParamsOf<B>));
}

export const MEMBERSHIP_INVARIANTS: readonly LineageInvariant[] = [
  membershipInvariant(
    'admit.magnitude.withheld',
    'no magnitude-term record is a source a primaries row\'s derivation won and was withheld from (additions/README.md#grouping-and-admission)',
    NO_EXCEPTIONS,
  ),
  membershipInvariant(
    'binding.unweighed-no-pulled-row',
    'every binding candidate is weighed on a row the astrometry pull carries (binding/README.md#the-candidates-have-to-be-in-the-astrometry-pull)',
    NO_EXCEPTIONS,
  ),
];

function row<B extends Branch>(key: string, branch: B, params: ParamsOf<B>, evidence: readonly string[] = []): LineageRow {
  return stageRow(MEMBERSHIP_CODES, key, branch, params as LineageParams, evidence);
}

function paramsAs<B extends Branch>(r: LineageRow, branch: B): ParamsOf<B> {
  if (r.code !== MEMBERSHIP_CODES.code(branch)) throw new Error(`${r.key}: ${r.code} read as ${branch}`);
  return paramsOf(r) as ParamsOf<B>;
}

export function membershipLineageRow({ key, outcome: o }: KeyedOutcome): LineageRow {
  switch (o.kind) {
    case 'admit-spine': return row(key, spineAdmitBranch(o.binding), {});
    case 'fold': return row(key, 'fold', {}, [o.survivor]);
    case 'admit-addition': return row(key, additionAdmitBranch(o.reason, o.binding), {}, o.members);
    case 'component': return row(key, 'component', { designation: o.designation }, o.members);
    case 'admit-magnitude':
      return o.ownCandidate === null
        ? row(key, 'admit.magnitude.no-own-candidate', {})
        : row(key, OWN_CANDIDATE_BRANCHES[o.ownCandidate.reason], {}, [o.ownCandidate.of]);
    case 'spine-binding':
      return row(key, 'lead' in o ? `binding.${o.outcome}.${o.lead}` : `binding.${o.outcome}`, {
        derived_source_id: o.sourceId, derived_via: o.via, source_letters: o.sourceLetters, hip_letters: o.hipLetters,
      });
    case 'spine-binding-queued':
      return row(key, 'lead' in o ? `binding.${o.outcome}.${o.lead}` : `binding.${o.outcome}`, {
        ...o.review, source_letters: o.sourceLetters, hip_letters: o.hipLetters,
      });
    case 'identity-queued':
      return row(key, o.subject === 'spine' ? 'binding.unconfirmed' : 'addition-binding.unconfirmed', {
        ...o.review, source_letters: o.sourceLetters, hip_letters: o.hipLetters,
      });
    case 'identity-witness':
      return row(key, o.subject === 'spine' ? 'binding.identity-witness' : 'addition-binding.identity-witness', {
        source_id: o.sourceId, separation_arcsec: milliCell(o.separationArcsec), g_mag: milliCell(o.gMag), v_mag: milliCell(o.vMag),
      });
    case 'sibling-overruled':
      return row(key, o.subject === 'spine' ? 'binding.sibling-overruled-by-position' : 'addition-binding.sibling-overruled-by-position', { source_id: o.sourceId });
    case 'placement': {
      const of = o.subject === 'spine' ? 'binding' : 'addition-binding';
      const params = {
        source_id: o.sourceId, separation_arcsec: milliCell(o.separationArcsec),
        ...(o.gMag === null ? {} : { g_mag: milliCell(o.gMag) }),
        ...(o.vMag === null ? {} : { v_mag: milliCell(o.vMag) }),
        ...(o.over === null ? {} : { over: o.over }),
      };
      return o.refused === null
        ? row(key, `${of}.position-placement`, params)
        : row(key, `${of}.position-placement-refused`, { ...params, refused: o.refused });
    }
    case 'position-witness':
      return row(key, o.subject === 'spine' ? 'binding.position-nearest-witness' : 'addition-binding.position-nearest-witness', {
        source_id: o.sourceId, separation_arcsec: milliCell(o.separationArcsec),
        ...(o.gMag === null ? {} : { g_mag: milliCell(o.gMag) }),
        ...(o.vMag === null ? {} : { v_mag: milliCell(o.vMag) }),
        others: String(o.others), ...(o.disputedBy === null ? {} : { disputed_by: o.disputedBy }),
      });
    case 'candidate-refused':
      return row(key, REFUSAL_BRANCHES[o.subject][o.refusal], { source_id: o.sourceId, via: o.via });
    case 'candidate-unweighed':
      return row(key, 'binding.unweighed-no-pulled-row', { source_id: o.sourceId, via: o.via }, o.items);
    case 'disposition':
      return row(key, `disposition.${o.outcome}.${o.queue}`, { ...o.review, keep_source_id: o.keep, basis: o.basis });
    case 'addition-binding':
      return row(key, 'lead' in o ? `addition-binding.${o.outcome}.${o.lead}` : `addition-binding.${o.outcome}`, { source_id: o.sourceId, via: o.via });
    case 'consensus': return row(key, 'binding.consensus', {});
    case 'ungateable': return row(key, 'binding.ungateable', {});
    case 'weighed-null-g': return row(key, 'binding.weighed-null-g', { source_id: o.sourceId, via: o.via });
    case 'asserted': return row(key, 'disposition.asserted', { keep_source_id: o.keep, basis: o.basis });
    case 'ships-none': return row(key, 'binding.ships-none', {});
    case 'bright': return row(key, o.overlayEntry ? 'overlay.bright.entry' : 'overlay.bright.no-entry', {});
    case 'unattested': return row(key, UNATTESTED_BRANCHES[o.cell], { value: o.value });
    case 'addition-contested':
      return row(key, o.by === 'runner-up' ? 'addition-binding.contested' : 'addition-binding.position-disputed', { ...o.review, source_letters: o.sourceLetters, hip_letters: o.hipLetters });
    case 'route-disagree':
      return row(key, 'addition-binding.route-disagree', { tyc_source_id: o.tycSourceId, hip_source_id: o.hipSourceId });
    case 'blocked-designation':
      return row(key, 'addition.blocked-designation', { designations: o.designations.join('|') });
    case 'label-flip':
      return row(key, labelBranch(o.flip.disposition, o.flip.field), {
        label: o.flip.label, spine: o.flip.spine,
        overlay: o.flip.overlay, applied: o.flip.applied,
      });
    case 'label-drop':
      return row(key, LABEL_DROP_BRANCHES[o.reason], { cell: o.cell, value: o.value });
    case 'hd-other-hip-simbad-silent':
      return row(key, 'label-drop.not-taken.hd-simbad-silent', { cell: 'hd', value: o.value });
    case 'merge': return mergeRow(key, o.divergence);
    default: {
      const unmapped: never = o;
      throw new Error(`membership outcome with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

const separationsEvidence = (separations: readonly WitnessSeparation[]): string =>
  separations.map((s) => `${s.tyc} ${s.separationArcsec.toFixed(3)}"`).join('|');

/** The HIP's Gaia source, or every entry's separation from HIP2's carried position. */
function pairWitnessEvidence(w: PairWitness): string {
  return w.by === 'gaia' ? w.sourceId : separationsEvidence(w.separations);
}

/** The queue reason, and for an unwitnessed pair what HIP2's position found. */
function pairQueuedEvidence(q: PairQueued): string {
  if (q.reason !== 'unwitnessed') return q.reason;
  if (q.position.kind === 'no-hip2-position') return 'unwitnessed; no-hip2-position';
  return `unwitnessed; ${q.position.kind}; ${separationsEvidence(q.position.separations)}`;
}

/** `held` where another spine record ships the value, then the rule's verdict. */
function derivedOnlyEvidence(v: DerivedOnlyVerdict): string {
  if ('disposed' in v) {
    return v.disposed === 'undecided' ? `${v.held ? 'held' : 'free'}; undecided, ${v.queued}` : `held; ${v.disposed}; from ${v.from}`;
  }
  if ('settled' in v) return v.settled;
  if ('fills' in v) return `free; ${v.fills}`;
  if ('holder' in v) return `held; ${v.holder}`;
  if ('moves' in v) return `held; ${v.moves}; from ${v.from}`;
  if ('refused' in v) return v.refused;
  return `${v.held ? 'held' : 'free'}; ${v.queued}`;
}

const DERIVED_ONLY_MOVE_EVIDENCE = /^held; [^;]+; from (\S+)$/;

const renumberedEvidence = (ships: string, rule: string): string => `ships ${ships}; ${rule}`;
const RENUMBERED_EVIDENCE = /^ships ([^;]+); [^;]+$/;

const unlinkedLeavesEvidence = (v: UnlinkedLeaves): string =>
  `leaves ${v.ships}; ${v.leaves}; onto ${landingEntry(v) ?? 'no spine record'}`;
const UNLINKED_LEAVES_EVIDENCE = /; leaves ([^;]+); [^;]+; onto /;

/** The value a ledger row's edit took off a record, read back from its evidence: a derived-only move's off the record
 *  holding it, a renumbering's and an unlinked departure's off its own. Null where the row edits nothing. */
export function labelRemovalOf(r: MergeDivergenceRow): { cell: string; value: string } | null {
  if (r.divergence === 'derived_only') return DERIVED_ONLY_MOVE_EVIDENCE.test(r.evidence) ? { cell: r.cells, value: r.derived } : null;
  const evidence = r.divergence === 'renumbered' ? RENUMBERED_EVIDENCE : r.divergence === 'unlinked' ? UNLINKED_LEAVES_EVIDENCE : null;
  const ships = evidence?.exec(r.evidence)?.[1];
  return ships === undefined ? null : { cell: r.cells, value: ships };
}

function mergeRow(key: string, d: MergeDivergence): LineageRow {
  switch (d.kind) {
    case 'unlinked': {
      const witness = d.separations.length === 0 ? '' : `; v70a ${d.separations[0].separationArcsec.toFixed(1)}"`;
      const params = { cells: d.cell, derived: d.witnessed };
      if ('settled' in d.verdict) {
        return row(key, unlinkedSettledBranch(d.cell, d.verdict.settled), { ...params, evidence: `${d.published}${witness}` });
      }
      if ('disposed' in d.verdict) {
        return row(key, UNLINKED_STANDS_BRANCHES[d.verdict.disposed], { ...params, evidence: `${d.published}; ${d.verdict.disposed}${witness}` });
      }
      if ('leaves' in d.verdict) {
        return row(key, UNLINKED_LEAVES_BRANCHES[d.verdict.leaves], { ...params, evidence: `${d.published}; ${unlinkedLeavesEvidence(d.verdict)}${witness}` });
      }
      return row(key, unlinkedQueuedBranch(d.cell), { ...params, evidence: `${d.published}; ${d.verdict.queued}${witness}` });
    }
    case 'pair-confirmed':
      return row(key, d.witness.by === 'gaia' ? 'merge.pair.confirmed' : 'merge.pair.hip2.confirmed', {
        cells: 'hip', derived: d.owner, evidence: pairWitnessEvidence(d.witness),
      });
    case 'pair-moves': {
      const prefix = d.witness.by === 'gaia' ? 'merge.pair' : 'merge.pair.hip2';
      return row(key, d.onto === 'entry' ? `${prefix}.moves` : `${prefix}.moves-record`, {
        cells: 'hip', derived: d.owner, evidence: pairWitnessEvidence(d.witness),
      });
    }
    case 'pair-disposed':
      return row(key, PAIR_DISPOSED_BRANCHES[d.owner][d.onto], {
        cells: 'hip', derived: d.keep, evidence: d.basis,
      });
    case 'pair-review':
      return row(key, PAIR_REVIEW_BRANCHES[d.reason], { cells: 'hip', derived: d.entries.join('|'), evidence: pairQueuedEvidence(d) });
    case 'derived-only':
      return row(key, derivedOnlyVerdictBranch(d.cell, d.verdict), {
        cells: d.cell, derived: d.value, evidence: derivedOnlyEvidence(d.verdict),
      });
    case 'renumbered':
      return row(key, 'merge.renumbered.gl.cns5-hip', { cells: d.cell, derived: d.value, evidence: renumberedEvidence(d.ships, d.rule) });
    case 'differs': {
      const evidence = `from ${d.link.from}; ships ${d.ships ?? 'none'}`;
      const params = { cells: d.link.to, derived: d.derived.join('|') };
      if ('settled' in d.verdict) {
        return row(key, differsSettledBranch(d.link, d.verdict.settled), { ...params, evidence });
      }
      if (isDisposable(d) && 'disposed' in d.verdict) {
        return row(key, differsDisposedBranch(d.link, d.verdict.disposed), { ...params, evidence: `${evidence}; ${d.verdict.disposed}, ${d.verdict.queued}` });
      }
      return row(key, differsQueuedBranch(d.link), { ...params, evidence: `${evidence}; ${d.verdict.queued}` });
    }
    default: {
      const unmapped: never = d;
      throw new Error(`merge divergence with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

function invert<V extends string, B extends Branch>(table: Record<V, B>): Map<string, [V, B]> {
  return new Map(Object.entries<B>(table).map(([v, b]) => [MEMBERSHIP_CODES.code(b), [v as V, b]]));
}

const byCode = <V extends string, B extends Branch>(values: readonly V[], branch: (v: V) => B): Map<string, [V, B]> => (
  new Map(values.map((v) => [MEMBERSHIP_CODES.code(branch(v)), [v, branch(v)]]))
);

export interface MembershipLedgers {
  ledger: AdditionLedgerRow[];
  bindingReview: BindingReviewRow[];
  labelDrops: LabelDropRow[];
  flips: LabelFlip[];
  mergeDivergence: MergeDivergenceRow[];
  pairReview: PairReviewRow[];
}

export function membershipLedgers(
  rows: readonly LineageRow[], identity: ReadonlyMap<string, IdentityRow>,
): MembershipLedgers {
  const additionReasons = new Map<string, AdditionReason>(ADDITION_REASONS.flatMap(
    (r) => ADDITION_BINDING_CLASSES.map((c) => [MEMBERSHIP_CODES.code(additionAdmitBranch(r, c)), r] as const),
  ));
  const dropReasons = invert(LABEL_DROP_BRANCHES);
  const flipBranches = new Map<string, { disposition: LabelDisposition; field: LabelField; branch: LabelBranch }>(
    LABEL_DISPOSITIONS.flatMap((d) => dispositionFields(d).map(
      (f) => [MEMBERSHIP_CODES.code(labelBranch(d, f)), { disposition: d, field: f, branch: labelBranch(d, f) }] as const,
    )),
  );
  const queued = new Map<string, readonly [BindingReviewVerdict, QueuedBranch]>(QUEUED_BRANCHES.map(
    ([verdict, branch]) => [MEMBERSHIP_CODES.code(branch), [verdict, branch]],
  ));
  const disposed = byCode(
    BINDING_DISPOSITIONS.flatMap((d) => DISPOSITION_QUEUES.map((q): DispositionBranch => `disposition.${d}.${q}`)),
    (b) => b,
  );
  const of = (key: string): IdentityRow => {
    const id = identity.get(key);
    if (id === undefined) throw new Error(`membership lineage: ${key} has no identity row`);
    return id;
  };
  const tuple = (id: IdentityRow) => recordIdentifiersOf(id);
  const dropped = (key: string, cell: string, value: string): Pick<LabelDropRow, 'cell' | 'value'> => {
    try {
      const number = idCell(value);
      if (number === null) throw new Error('the value is empty');
      return { cell: oneOfCell(cell, LABEL_DROP_CELLS), value: number };
    } catch (e) {
      throw new Error(`membership lineage: ${key}'s label drop: ${(e as Error).message}`);
    }
  };

  const merged = new Map<string, [MergeDivergenceKind, MergeBranch]>(MERGE_BRANCHES.flatMap(({ branch, ledger }) => (
    ledger === null ? [] : [[MEMBERSHIP_CODES.code(branch), [ledger, branch]] as const]
  )));
  const pairReviews = invert(PAIR_REVIEW_BRANCHES);
  const out: MembershipLedgers = {
    ledger: [], bindingReview: [], labelDrops: [], flips: [], mergeDivergence: [], pairReview: [],
  };
  const review = new Map<string, BindingReviewRow>();
  const reviewRow = (verdict: BindingReviewVerdict, cells: BindingReviewCells): BindingReviewRow => (
    Object.fromEntries(BINDING_REVIEW_COLUMNS.map((c) => [c, c === 'verdict' ? verdict : cells[c]])) as BindingReviewRow
  );
  for (const r of rows) {
    const addition = additionReasons.get(r.code);
    const drop = dropReasons.get(r.code);
    const flip = flipBranches.get(r.code);
    const queue = queued.get(r.code);
    const disposal = disposed.get(r.code);
    const merge = merged.get(r.code);
    const pairReview = pairReviews.get(r.code);
    if (pairReview !== undefined) {
      const { derived } = paramsAs(r, pairReview[1]);
      out.pairReview.push({ ...tuple(of(r.key)), entries: derived.split('|'), reason: pairReview[0] });
    } else if (merge !== undefined) {
      out.mergeDivergence.push({ ...tuple(of(r.key)), divergence: merge[0], ...paramsAs(r, merge[1]) });
    } else if (addition !== undefined) out.ledger.push({ ...tuple(of(r.key)), reason: addition });
    else if (r.code === MEMBERSHIP_CODES.code('component')) {
      const { designation } = paramsAs(r, 'component');
      out.ledger.push({ ...tuple(of(r.key)), reason: `${COMPONENT_REASON_PREFIX}${designation}` });
    } else if (drop !== undefined) {
      const { cell, value } = paramsAs(r, drop[1]);
      out.labelDrops.push({ ...tuple(of(r.key)), ...dropped(r.key, cell, value), reason: drop[0] });
    } else if (flip !== undefined) {
      out.flips.push({
        sourceId: of(r.key).gaia_source_id, field: flip.field, ...paramsAs(r, flip.branch), disposition: flip.disposition,
      });
    } else if (queue !== undefined) {
      review.set(r.key, reviewRow(queue[0], paramsAs(r, queue[1])));
    } else if (disposal !== undefined && !review.has(r.key)) {
      review.set(r.key, reviewRow('disposed', paramsAs(r, disposal[1])));
    }
  }
  out.bindingReview.push(...review.values());
  return out;
}

/** Membership's count block: its lines folded per live code. */
export type MembershipCounts = StageCounts<typeof MEMBERSHIP_CODES>;

/** see README.md#membership-lineage */
export type MembershipDerivedCounts = Readonly<Record<
  | 'labelNoOverlayEntry'
  | `labelAgree.${LabelField}`
  | `labelSpineOnly.${LabelField}`
  | 'sharedDesignations'
  | 'rowsWithHdAlt'
  | 'rowsWithHrAlt'
  | 'flamsteedRefusals'
  | `spineCellsCorrected.${SpineCorrectionCell}`,
  number
>>;

type LiveBranch = typeof MEMBERSHIP_CODES extends StageCodes<string, string, infer L> ? L : never;

const DERIVATION_OUTCOMES = [
  'bound', 'rescued', 'identified', 'position-placed', 'position-nearest', 'refused', 'contested', 'position-disputed', 'collision', 'sol',
] as const;
const STAGE_PREFIX = `${MEMBERSHIP_CODES.stage}.` as const;
const countOf = (counts: MembershipCounts) => (branch: LiveBranch): number => counts[MEMBERSHIP_CODES.liveCode(branch)];
const sumOver = (counts: MembershipCounts) => (branches: readonly LiveBranch[]): number => sumOf(counts, STAGE_PREFIX, branches);

/** The totals the ledgers and logs read: sums of membership's codes, never snapshot keys. */
export function membershipTotals(counts: MembershipCounts) {
  const n = countOf(counts);
  const sum = sumOver(counts);
  const spineAdmits = sum(SPINE_ADMISSION);
  const additionsByReason = Object.fromEntries(ADDITION_REASONS.map(
    (r) => [r, sum(additionAdmission(r))],
  )) as Record<AdditionReason, number>;
  const additions = ADDITION_REASONS.reduce((total, r) => total + additionsByReason[r], 0);
  const magnitudeRows = sum(MAGNITUDE_ADMISSION);
  const admittedAs = (c: PrimariesBindingClass): number => n(spineAdmitBranch(c)) + (c === 'reviewed' ? 0 : sum(
    ADDITION_REASONS.map((r) => additionAdmitBranch(r, c)),
  ));
  const bindingByClass: Record<BindingClass, number> = {
    crosswalk_gated: admittedAs('crosswalk_gated'),
    simbad_corroborated: admittedAs('simbad_corroborated'),
    reviewed: admittedAs('reviewed'),
    position_witnessed: admittedAs('position_witnessed'),
    gaia_native: magnitudeRows,
    none: admittedAs('none'),
  };
  const disposed = (q: DispositionQueue) => sum(BINDING_DISPOSITIONS.map((d): LiveBranch => `disposition.${d}.${q}`));
  const reviewByVerdict: Record<BindingReviewVerdict, number> = {
    contested: sum(CONTESTED_LEADS.map((l): LiveBranch => `binding.contested.${l}`)) + n('addition-binding.contested')
      + n('binding.position-disputed') + n('addition-binding.position-disputed'),
    collision: n('binding.collision'),
    unconfirmed: n('binding.unconfirmed') + n('addition-binding.unconfirmed'),
    disposed: disposed('settled'),
  };
  const isContestedLead = (l: BindingSource): l is ContestedLead => (CONTESTED_LEADS as readonly string[]).includes(l);
  const led = (o: 'bound' | 'rescued' | 'identified'): number => sum(BINDING_SOURCES.map((l): LiveBranch => `binding.${o}.${l}`));
  const derivation = {
    bound: led('bound'),
    rescued: led('rescued'),
    identified: led('identified'),
    'position-placed': n('binding.position-placed'),
    'position-nearest': n('binding.position-nearest'),
    refused: n('binding.refused'),
    contested: sum(CONTESTED_LEADS.map((l): LiveBranch => `binding.contested.${l}`)),
    'position-disputed': n('binding.position-disputed'),
    collision: n('binding.collision'),
    sol: n('binding.sol'),
  };
  const spineLeads = Object.fromEntries(BINDING_SOURCES.map((l) => [l,
    n(`binding.bound.${l}`) + n(`binding.rescued.${l}`) + n(`binding.identified.${l}`) + (isContestedLead(l) ? n(`binding.contested.${l}`) : 0),
  ])) as Record<BindingSource, number>;
  const additionLeads = Object.fromEntries(BINDING_SOURCES.map((l) => [l,
    n(`addition-binding.bound.${l}`) + n(`addition-binding.rescued.${l}`) + n(`addition-binding.identified.${l}`),
  ])) as Record<BindingSource, number>;
  return {
    manifestRows: spineAdmits + additions + magnitudeRows,
    derivation,
    spineLeads,
    ownCandidates: Object.fromEntries(Object.entries(OWN_CANDIDATE_BRANCHES).map(([r, b]) => [r, n(b)])) as Record<OwnCandidateReason, number>,
    additionLeads,
    spineAdmits,
    spineRows: spineAdmits + n('fold'),
    additionsByReason,
    bindingByClass,
    additions,
    magnitudeRows,
    reviewByVerdict,
    reviewRows: BINDING_REVIEW_VERDICTS.reduce((total, v) => total + reviewByVerdict[v], 0),
    dispositions: Object.fromEntries(BINDING_DISPOSITIONS.map(
      (d) => [d, sum(DISPOSITION_QUEUES.map((q): LiveBranch => `disposition.${d}.${q}`))],
    )) as Record<BindingDisposition, number>,
    labelDropsByReason: Object.fromEntries(Object.entries(LABEL_DROP_BRANCHES).map(([r, b]) => [r, n(b)])) as Record<LabelDropReason, number>,
  };
}

export function membershipSummary(counts: MembershipCounts, derived: MembershipDerivedCounts): string {
  const n = countOf(counts);
  const t = membershipTotals(counts);
  const list = <K extends string>(keys: readonly K[], of: (k: K) => number): string => keys.map((k) => `${k} ${of(k)}`).join(', ');
  const lines = [
    `manifest: ${t.manifestRows} rows — ${t.spineAdmits} from the spine `
      + `(${n('fold')} folded), ${t.additions} admitted (${list(ADDITION_REASONS, (r) => t.additionsByReason[r])}), `
      + `${t.magnitudeRows} from the magnitude term; ${n('component')} groups resolve onto an existing record; `
      + `bindings ${list(BINDING_CLASSES, (c) => t.bindingByClass[c])}`,
    `derivation: ${list(DERIVATION_OUTCOMES, (o) => t.derivation[o])}; `
      + `led by ${list(BINDING_SOURCES, (l) => t.spineLeads[l])}, consensus ${n('binding.consensus')}, `
      + `asserted by review ${n('disposition.asserted')}; gate refused mag ${n('binding.gate-mag')}, sibling ${n('binding.gate-sibling')}; `
      + `${n('binding.ungateable')} rows have a candidate and no printed V; ${n('binding.weighed-null-g')} candidates on a row with no published G`,
    `review queue: ${list(BINDING_REVIEW_VERDICTS, (v) => t.reviewByVerdict[v])}; dispositions ${list(BINDING_DISPOSITIONS, (d) => t.dispositions[d])}; `
      + `additions led by ${list(BINDING_SOURCES, (l) => t.additionLeads[l])}, `
      + `source on the spine ${n('addition-binding.on-spine')}, gate-refused ${n('addition-binding.refused')}, `
      + `shared ${n('addition-binding.shared')}, contested ${n('addition-binding.contested')}, `
      + `TYC/HIP route disagreement ${n('addition-binding.route-disagree')}, blocked designation ${n('addition.blocked-designation')}`,
    `spine corrections: ${n('fold')} rows folded, ${list(SPINE_CORRECTION_CELLS, (c) => derived[`spineCellsCorrected.${c}`])} cells set; `
      + `${derived.sharedDesignations} designations on two rows; ${derived.rowsWithHdAlt} rows with an HD alias, ${derived.rowsWithHrAlt} with an HR alias`,
    `unattested cells: ${list(UNATTESTED_CELLS, (c) => n(UNATTESTED_BRANCHES[c]))}; `
      + `labels dropped: ${list(LABEL_DROP_REASONS, (r) => t.labelDropsByReason[r])}`,
    `label merge: ${derived.labelNoOverlayEntry} spine rows have no overlay entry at all (${n('binding.ships-none')} ship no `
      + `source; the rest ship one absent from both cross-walks), including ${n('overlay.bright.no-entry')} of `
      + `${n('overlay.bright.no-entry') + n('overlay.bright.entry')} rows at V <= ${BRIGHT_TIER_MAG_CEILING}. Those labels ride the inherited spine, not the overlay.`,
  ];
  for (const field of LABEL_FIELDS) {
    const of = (d: LabelDisposition): number => (dispositionFields(d).includes(field) ? n(labelBranch(d, field)) : 0);
    const covered = derived[`labelAgree.${field}`];
    const keyed = covered + of('overlay-wins') + derived[`labelSpineOnly.${field}`];
    lines.push(
      `  ${field.padEnd(6)} ${String(covered).padStart(7)} / ${String(keyed).padStart(7)} (${percentOf(covered, keyed)}) — `
        + list(LABEL_DISPOSITIONS, of),
    );
  }
  return lines.join('\n');
}

export interface MultiplesComponent {
  readonly systemId: string;
  readonly comp: string;
  readonly hip: number | null;
}

/** A key's identity row: the current build's, else the baseline's, read only on the first key the build lacks. */
export function identityLookup(
  current: readonly IdentityRow[], baseline: () => Iterable<IdentityRow>,
): (key: string) => IdentityRow | undefined {
  let now: Map<string, IdentityRow> | undefined;
  let before: Map<string, IdentityRow> | undefined;
  return (key) => {
    now ??= new Map(current.map((r) => [r.key, r]));
    const row = now.get(key);
    if (row !== undefined) return row;
    before ??= new Map([...baseline()].map((r) => [r.key, r]));
    return before.get(key);
  };
}

/** /scripts/binaries/resolve/README.md#binding-lineage */
export function componentsOfBindingLineage(rows: Iterable<LineageRow>): MultiplesComponent[] {
  const out: MultiplesComponent[] = [];
  for (const row of rows) {
    if (!row.code.startsWith('component-binding.hip.')) continue;
    const component = parseComponentRowKey(row.key);
    const hip = paramsOf(row).hip;
    if (component === null || hip === undefined) continue;
    out.push({ ...component, hip: hipOfDesignation(hip) });
  }
  return out;
}

/** The change report's `multiples` column: the multiples.tsv components the
 *  record's HIP names, as the baseline's component-binding stage records them. */
export function multiplesComponentJoin(
  identityOf: (key: string) => IdentityRow | undefined, multiples: readonly MultiplesComponent[],
): DiffJoin {
  const byHip = new Map<string, string[]>();
  for (const m of multiples) {
    if (m.hip === null) continue;
    const list = byHip.get(String(m.hip)) ?? [];
    list.push(`${m.systemId}/${m.comp}`);
    byHip.set(String(m.hip), list);
  }
  return {
    name: 'multiples',
    of: (key) => {
      const hip = identityOf(key)?.hip ?? '';
      return hip === '' ? '' : (byHip.get(hip) ?? []).join('|');
    },
  };
}
