// build:membership as a lineage stage: its reason codes, outcome union and serialiser, the ledgers as views, and its count blocks with their totals and log. See README.md#membership-lineage.

import {
  LABEL_DISPOSITIONS, LABEL_FIELDS, dispositionFields,
  type HdHrDisposition, type AliasField, type LabelDisposition, type LabelField, type LabelFlip,
} from '../classic-ids/label-merge/label-merge-pure';
import { recordIdentifiersOf, type IdentityRow } from '../lineage/identity/identity-pure';
import { FLAMSTEED_SOURCES, type FlamsteedSource, type SourcedFlamsteed } from '../flamsteed/flamsteed-pure';
import { flamsteedText } from '../flamsteed/flamsteed-text-pure';
import type { DiffJoin } from '../lineage/lineage-diff-pure';
import { lineageInvariant, NO_EXCEPTIONS, type LineageInvariant } from '../lineage/invariants/lineage-invariant-pure';
import { paramsOf, stageRow, type LineageParams, type LineageRow } from '../lineage/lineage-row-pure';
import {
  outcomeCode, refusalCode, retired, stageCodes, withParams, LIVE, type CodeDeclaration, type Retired, type StageCodes, type StageCounts,
} from '../lineage/reason-codes/reason-codes-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { decimalParam, enumParam, optional, textParam, type ParamValues } from '../lineage/reason-codes/code-params-pure';
import { GATE_REASONS, type GateReason } from './binding/binding-gate-pure';
import type { IdentifierCell } from '../spine/primaries-audit-pure';
import { BRIGHT_TIER_MAG_CEILING } from '../classic-ids/classic-id-overlay-pure';
import { BINDING_SOURCES, type BindingSource } from './binding/binding-derivation-pure';
import {
  BINDING_REVIEW_COLUMNS, COMPONENT_REASON_PREFIX,
  ADDITION_REASONS, BINDING_CLASSES, BINDING_REVIEW_VERDICTS, V70A_LISTED_REASONS,
  type V70aListedReason, type V70aListedRow,
  type BindingClass,
  type AdditionLedgerRow, type AdditionReason, type BindingReviewRow, type BindingReviewVerdict,
  type OwnCandidate, type OwnCandidateReason,
} from './ledger-rows-pure';
import { BINDING_DISPOSITIONS, type BindingDisposition } from './binding/binding-review-dispositions-pure';
import { percentOf, sumOf } from '../../util/counts/tally-pure';
import { GL_RUNGS, HD_SEED_REASONS, type GlRung, type SeededHd } from './seeding/seed-records-pure';
import { RETIRED_MERGE_CODES, RETIRED_SPINE_DIFF_CODES } from './retired-merge-codes';
import {
  type PairReviewReason, type PairReviewRow,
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
  tycho2(tyc: string): string;
  tyc2Hd(row: Tyc2HdRowId): string;
  i239(hip: number): string;
  cns5(id: number): string;
  v70a(key: string): string;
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

/** What put a seeded row in the manifest: the spine's roster (the Sun's row among it), or the V/70A cohort. */
export const SEED_ADMITTERS = ['spine', 'v70a-cohort'] as const;
export type SeedAdmitter = (typeof SEED_ADMITTERS)[number];
type SeedAdmitBranch = `admit.${SeedAdmitter}.${ClassBranch<(typeof SPINE_BINDING_CLASSES)[number]>}`;
type AdditionAdmitBranch = `${AdditionBranch}.${ClassBranch<AdditionBindingClass>}`;
const seedAdmitBranch = (by: SeedAdmitter, c: PrimariesBindingClass): SeedAdmitBranch => `admit.${by}.${CLASS_BRANCHES[c]}`;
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

/** The classical cells a manifest row can ship unattested: `hd` fails the build instead (label-attestation/README.md). */
export const UNATTESTED_CELLS = ['hip', 'hr', 'gl'] as const satisfies readonly IdentifierCell[];
export type UnattestedCell = (typeof UNATTESTED_CELLS)[number];

const UNATTESTED_BRANCHES = {
  hip: 'unattested.hip',
  hr: 'unattested.hr',
  gl: 'unattested.gl',
} as const satisfies Record<UnattestedCell, string>;

const FLAMSTEED_CODES = {
  'flamsteed.wagman': withParams(outcomeCode('2027-01-01', 'The record takes the Flamsteed number Wagman 1987 identifies its HD as in Flamsteed\'s own catalogue.'), { designation: textParam() }),
  'flamsteed.wgsn': withParams(outcomeCode('2027-01-01', 'The record takes the Flamsteed number the IAU WGSN list gives its HD or HIP; Wagman 1987 identifies it with none, and the number is within Flamsteed\'s count for the constellation.'), { designation: textParam() }),
  'flamsteed.iv27a': withParams(outcomeCode('2027-01-01', 'The record takes the Flamsteed number IV/27A gives its HD or HIP; Wagman 1987 and the IAU WGSN list give the star none and the number to no other star, and it is within Flamsteed\'s count for the constellation.'), { designation: textParam() }),
  'flamsteed.simbad': withParams(outcomeCode('2027-01-01', 'The record takes the Flamsteed number SIMBAD gives its HD or HIP; Wagman 1987, the IAU WGSN list and IV/27A give the star none and the number to no other star, and it is within Flamsteed\'s count for the constellation.'), { designation: textParam() }),
} as const satisfies Record<`flamsteed.${FlamsteedSource}`, CodeDeclaration<typeof LIVE>>;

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
  'label.added.gl': '2026-11-12', 'label.added.hd': '2026-11-12', 'label.added.hip': '2026-11-12',
  'label.added.hr': '2026-11-12', 'label.close-pair.hd': '2026-12-30', 'label.close-pair.hr': '2026-12-30', 'label.extra-alias.hd': '2026-11-12', 'label.extra-alias.hr': '2026-11-12',
  'label.extra-dropped.gl': '2026-11-12', 'label.extra-dropped.hd': '2026-11-12',
  'label.extra-dropped.hip': '2026-11-12', 'label.extra-dropped.hr': '2026-11-12', 'label.extra-sibling-rendered.hd': '2026-11-12',
  'label.extra-sibling-rendered.hr': '2026-11-12', 'label.overlay-wins.gl': '2026-11-12',
  'label.overlay-wins.hd': '2026-11-12', 'label.overlay-wins.hip': '2026-11-12', 'label.overlay-wins.hr': '2026-11-12',
  'label.override-spine.gl': '2026-11-12', 'label.override-spine.hd': '2026-11-12',
  'label.override-spine.hip': '2026-11-12', 'label.override-spine.hr': '2026-11-12',
  'label.override-value.gl': '2026-11-12', 'label.override-value.hd': '2026-11-12', 'label.override-value.hip': '2026-11-12',
  'label.override-value.hr': '2026-11-12', 'label.suppressed-collision.gl': '2026-11-12',
  'label.suppressed-collision.hd': '2026-11-12', 'label.suppressed-collision.hip': '2026-11-12', 'label.suppressed-collision.hr': '2026-11-12',
};

const RETIRED_FLAM_DISPOSITIONS = ['added', 'overlay-wins', 'override-spine', 'override-value', 'suppressed-collision', 'extra-dropped'] as const;
const LABEL_FLIP_PARAMS = { label: textParam(), spine: textParam(), overlay: textParam(), applied: textParam() };

const LABEL_CODES = Object.fromEntries(LABEL_DISPOSITIONS.flatMap((d) => dispositionFields(d).map(
  (f): [LabelBranch, CodeDeclaration<typeof LIVE>] => {
    const branch = labelBranch(d, f);
    return [branch, withParams(outcomeCode(LABEL_ADDED[branch], `${LABEL_DESCRIPTIONS[d]} Identifier: ${f}.`), LABEL_FLIP_PARAMS)];
  },
))) as Record<LabelBranch, CodeDeclaration<typeof LIVE>>;

const RETIRED_FLAM_LABEL_CODES = Object.fromEntries(RETIRED_FLAM_DISPOSITIONS.map((d) => [
  `label.${d}.flam`, withParams(outcomeCode('2026-11-12', `${LABEL_DESCRIPTIONS[d]} Identifier: flam.`, 'none', retired('2027-01-01')), LABEL_FLIP_PARAMS),
])) as unknown as Record<`label.${(typeof RETIRED_FLAM_DISPOSITIONS)[number]}.flam`, CodeDeclaration<Retired>>;

const ADMIT_DESCRIPTIONS = {
  spine: 'An AT-HYG spine row becomes a manifest row on the merge decision it records.',
  'v70a-cohort': 'A star V/70A prints that is no Tycho-2 entry or HIP that seeds a record is admitted from V/70A.',
  'admitted:hd_link_gap': 'An IV/25 Tycho-2 star with an HD below 100,000 that AT-HYG never linked is admitted.',
  'admitted:hd_omitted': 'An IV/25 Tycho-2 star with an HD of 100,000 or more, outside AT-HYG\'s subset, is admitted.',
  'admitted:hip_omitted': 'An I/239 Hipparcos star with no IV/25 entry is admitted.',
  'admitted:cns5_census': 'A CNS5 nearby-star census row the spine lacks is admitted.',
} as const satisfies Record<SeedAdmitter | AdditionReason, string>;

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

const PAIR = 'Tycho-2 gives the record\'s HIP to two or more entries, and';
const PAIR_REVIEW_DESCRIPTIONS = {
  unwitnessed: 'the Gaia HIP cross-match names no source for the HIP, and HIP2\'s position falls on no entry or on more than one',
  no_entry_matches: 'no entry\'s Gaia TYC cross-match names the HIP\'s source',
  several_match: 'more than one entry\'s Gaia TYC cross-match names the HIP\'s source',
  gate_refused: 'the entry whose Gaia source is the HIP\'s does not bind that source under the binding gates',
} as const satisfies Record<PairReviewReason, string>;
const PAIR_REVIEW_BRANCHES = {
  unwitnessed: 'seed.hip.queued.unwitnessed',
  no_entry_matches: 'seed.hip.queued.no-entry-matches',
  several_match: 'seed.hip.queued.several-match',
  gate_refused: 'seed.hip.queued.gate-refused',
} as const satisfies Record<PairReviewReason, string>;

type PairReviewBranch = (typeof PAIR_REVIEW_BRANCHES)[PairReviewReason];

const HIP_SEED_BRANCHES = { position: 'seed.hip.hip2-position', gaia: 'seed.hip.gaia', disposed: 'seed.hip.disposed', ruled: 'seed.hip.ruled' } as const;
const HIP_SEED_PARAMS = { entry: textParam(), evidence: textParam() } as const;
const glSeedBranch = (r: GlRung): `seed.gl.${GlRung}` => `seed.gl.${r}`;
const GL_SEED_DESCRIPTIONS = {
  disposition: 'a committed cell disposition gives it',
  'cns5-source': 'CNS5\'s row for the record\'s own Gaia source names it',
  'cns5-hip': 'CNS5\'s row for the record\'s HIP names it',
  'v70a-hd': 'V/70A prints it beside the record\'s HD',
  'v70a-position': 'V/70A\'s position for it falls on the record\'s Tycho-2 entry alone',
  simbad: 'SIMBAD\'s object for the record\'s Gaia source carries it, and V/70A prints it with no HD',
  'v70a-cohort': 'V/70A prints it for a star no seeded Tycho-2 entry or HIP is',
} as const satisfies Record<GlRung, string>;

const hdSeedBranch = (w: SeededHd['why']): `seed.hd.${SeededHd['why']}` => `seed.hd.${w}`;
const HD_SEED_DESCRIPTIONS = {
  disposed: 'the record ships this HD on a committed cell disposition, over the ones its links print',
  refused: 'a committed cell disposition puts this HD, which a link prints for the record, on another entry',
  'undecided-shown': 'the record ships this HD while a committed cell disposition says no measurement decides between it and the one another link prints',
  'undecided-refused': 'the record does not take this HD, which IV/25 prints for it, while a committed cell disposition says no measurement decides whose it is',
  withheld: 'this HD, printed beside the record\'s HIP, is the star\'s on the named entry, and the record does not take it',
  'of-hip': 'IV/25 has none for the record\'s entry, and I/239 or IV/27A prints this one beside its HIP',
} as const satisfies Record<SeededHd['why'], string>;

const V70A_LISTED_BRANCHES = {
  component: 'v70a-listed.component',
  hd_on_record: 'v70a-listed.hd-on-record',
  star_on_record: 'v70a-listed.star-on-record',
  cns5_components: 'v70a-listed.cns5-components',
  unidentified: 'v70a-listed.unidentified',
} as const satisfies Record<V70aListedReason, string>;
type V70aListedBranch = (typeof V70A_LISTED_BRANCHES)[V70aListedReason];
const V70A_LISTED_DESCRIPTIONS = {
  component: 'another component of its system, or another number of its star, is on a record, which the evidence names',
  hd_on_record: 'it prints the HD of a star seeded from a Tycho-2 entry or a HIP',
  star_on_record: 'SIMBAD or CNS5 puts the number on a star seeded from the Tycho-2 entry or HIP the evidence names',
  cns5_components: 'no source is held for the system entry it prints, and CNS5 numbers the system\'s stars one by one, each admitted from there',
  unidentified: 'no held table says which star the number is',
} as const satisfies Record<V70aListedReason, string>;
const V70A_LISTED_PARAMS = { name: textParam(), comp: textParam(), evidence: textParam() } as const;
const V70A_LISTED_CODES = Object.fromEntries(V70A_LISTED_REASONS.map((r) => [
  V70A_LISTED_BRANCHES[r], withParams(outcomeCode('2027-01-01', `The V/70A row founds no record, and none answers to its number: ${V70A_LISTED_DESCRIPTIONS[r]}.`), V70A_LISTED_PARAMS),
])) as unknown as Record<V70aListedBranch, CodeDeclaration<typeof LIVE>>;

const CNS5_COVERED_PARAMS = { gl: textParam(), seeded: textParam(), source_id: optional(textParam()) } as const;

const pairReviewCode = (r: PairReviewReason) => withParams(
  outcomeCode('2026-12-31', `${PAIR} ${PAIR_REVIEW_DESCRIPTIONS[r]}: the HIP seeds a record on no entry and is queued for review.`),
  { entries: textParam(), evidence: textParam() },
);
/** What put a record's HIP on its Tycho-2 entry where Tycho-2 alone does not, and what gave it its GJ, or an HD IV/25 alone does not. */
const SEED_CODES = {
  'seed.hip.hip2-position': withParams(outcomeCode('2026-12-31', `${PAIR} HIP2's position falls on this one alone.`), HIP_SEED_PARAMS),
  'seed.hip.gaia': withParams(outcomeCode('2026-12-31', `${PAIR} the HIP's Gaia source is this one's.`), HIP_SEED_PARAMS),
  'seed.hip.disposed': withParams(outcomeCode('2026-12-31', `${PAIR} a committed pair-review disposition puts it on this one.`), HIP_SEED_PARAMS),
  'seed.hip.ruled': withParams(outcomeCode('2026-12-31', 'Tycho-2 names the record\'s HIP on no entry, and a committed cell disposition puts it on this one.'), HIP_SEED_PARAMS),
  'seed.hip.queued.unwitnessed': pairReviewCode('unwitnessed'),
  'seed.hip.queued.no-entry-matches': pairReviewCode('no_entry_matches'),
  'seed.hip.queued.several-match': pairReviewCode('several_match'),
  'seed.hip.queued.gate-refused': pairReviewCode('gate_refused'),
  'seed.gl.v70a-row': withParams(outcomeCode('2026-12-31', 'The record\'s Gliese number before the label merge: V/70A alone names the star, and the inherited roster lists the number.', 'none', retired('2027-01-01')), { gl: textParam() }),
  ...Object.fromEntries(GL_RUNGS.map((r) => [
    glSeedBranch(r), withParams(outcomeCode(r === 'v70a-cohort' ? '2027-01-01' : '2026-12-31', `The record's Gliese number before the label merge: ${GL_SEED_DESCRIPTIONS[r]}.`), { gl: textParam() }),
  ])) as unknown as Record<`seed.gl.${GlRung}`, CodeDeclaration<typeof LIVE>>,
  ...Object.fromEntries(HD_SEED_REASONS.map((w) => [
    hdSeedBranch(w), withParams(outcomeCode('2026-12-31', `The record's HD before the label merge: ${HD_SEED_DESCRIPTIONS[w]}.`), { hd: textParam(), holder: textParam() }),
  ])) as unknown as Record<`seed.hd.${SeededHd['why']}`, CodeDeclaration<typeof LIVE>>,
};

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
  ...classCodes('admit.v70a-cohort', {
    crosswalk_gated: '2027-01-01', simbad_corroborated: '2027-01-01', reviewed: '2027-01-01', position_witnessed: '2027-01-01', none: '2027-01-01',
  }, ADMIT_DESCRIPTIONS['v70a-cohort'], SPINE_BINDING_CLASSES),
  ...retiredPositionCode('admit.spine', '2026-11-18', ADMIT_DESCRIPTIONS.spine),
  fold: outcomeCode('2026-10-29', 'Review found the spine row duplicates another spine row; it folds onto that row and its SID merges into the survivor\'s.', 'merge', retired('2027-01-01')),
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
  ...RETIRED_FLAM_LABEL_CODES,
  ...LABEL_CODES,
  ...FLAMSTEED_CODES,
  'unattested.hip': outcomeCode('2026-11-12', 'The record ships a HIP no primary attests for it.'),
  'unattested.hr': outcomeCode('2026-11-12', 'The record ships an HR number no primary attests for it.'),
  'unattested.bayer': outcomeCode('2026-11-12', 'The record ships a Bayer designation no primary attests for it.', 'none', retired('2026-11-16')),
  'unattested.gl': outcomeCode('2026-11-12', 'The record ships a GJ designation no primary attests for it.'),
  'unattested.proper': outcomeCode('2026-11-12', 'The record ships a proper name no primary publishes; its disposition is the IAU-WGSN authority\'s.', 'none', retired('2026-12-30')),
  'label-drop.flamsteed-unattested': outcomeCode('2026-10-29', 'No primary publishes this Flamsteed number for the star, so it leaves the record.', 'none', retired('2027-01-01')),
  'label-drop.hd-unattested': outcomeCode('2026-10-29', 'No HD primary publishes this HD number for the star, so it leaves the record.', 'none', retired('2026-12-31')),
  'label-drop.hd-other-hip': outcomeCode('2026-11-17', 'I/239 prints no HD for the record\'s HIP, and I/239 and SIMBAD both give this HD to another HIP whose spine record ships it, so it leaves the record.', 'none', retired('2026-12-31')),
  'label-drop.not-taken.hd-simbad-silent': outcomeCode('2026-11-17', 'I/239 prints no HD for the record\'s HIP and gives this HD to another HIP whose spine record ships it, but SIMBAD\'s identifier pull holds no object for that HIP, so the HD stays.', 'none', retired('2026-12-31')),
  ...SEED_CODES,
  ...V70A_LISTED_CODES,
  'cns5-covered': withParams(outcomeCode('2027-01-01', 'The CNS5 row founds no record: a star of its system is seeded from V/70A, and the binding gives this row no Gaia source, or that star\'s. The source is the one CNS5 prints for it, if any.'), CNS5_COVERED_PARAMS),
  ...RETIRED_SPINE_DIFF_CODES,
  ...RETIRED_MERGE_CODES,
});


export type BindingReviewCells = Omit<BindingReviewRow, 'verdict'>;

export type MembershipOutcome =
  | { readonly kind: 'admit-seeded'; readonly by: SeedAdmitter; readonly binding: PrimariesBindingClass }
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
  | { readonly kind: 'seed-hip'; readonly by: keyof typeof HIP_SEED_BRANCHES; readonly entry: string; readonly evidence: string }
  | { readonly kind: 'seed-hip-queued'; readonly reason: PairReviewReason; readonly entries: readonly string[]; readonly evidence: string }
  | ({ readonly kind: 'seed-hd' } & SeededHd)
  | { readonly kind: 'seed-gl'; readonly by: GlRung; readonly gl: string }
  | { readonly kind: 'v70a-listed' } & V70aListedRow
  | { readonly kind: 'cns5-covered'; readonly gl: string; readonly seeded: string; readonly sourceId: string | null }
  | { readonly kind: 'label-flip'; readonly flip: Omit<LabelFlip, 'sourceId'> }
  | ({ readonly kind: 'flamsteed' } & SourcedFlamsteed);

export interface KeyedOutcome {
  readonly key: string;
  readonly outcome: MembershipOutcome;
}

type Branch = Parameters<typeof MEMBERSHIP_CODES.code>[0];

/** The codes of the rows that admit a record into the manifest: what a new SID's mint event carries. */
const SEED_ADMISSION = SEED_ADMITTERS.flatMap((by) => SPINE_BINDING_CLASSES.map((c) => seedAdmitBranch(by, c)));
const additionAdmission = (r: AdditionReason) => ADDITION_BINDING_CLASSES.map((c) => additionAdmitBranch(r, c));
const MAGNITUDE_ADMISSION = ['admit.magnitude.no-own-candidate', ...Object.values(OWN_CANDIDATE_BRANCHES)] as const;

export const MEMBERSHIP_ADMISSION_CODES: ReadonlySet<string> = new Set(
  ([...SEED_ADMISSION, ...ADDITION_REASONS.flatMap(additionAdmission), ...MAGNITUDE_ADMISSION] satisfies readonly Branch[])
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
  : B extends `flamsteed.${FlamsteedSource}` ? { designation: string }
  : B extends `unattested.${UnattestedCell}` ? { value: string }
  : B extends PairReviewBranch ? { entries: string; evidence: string }
  : B extends (typeof HIP_SEED_BRANCHES)[keyof typeof HIP_SEED_BRANCHES] ? { entry: string; evidence: string }
  : B extends `seed.gl.${GlRung}` ? { gl: string }
  : B extends `seed.hd.${SeededHd['why']}` ? { hd: string; holder: string }
  : B extends 'cns5-covered' ? ParamValues<typeof CNS5_COVERED_PARAMS>
  : B extends V70aListedBranch ? Omit<V70aListedRow, 'reason'>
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
    case 'admit-seeded': return row(key, seedAdmitBranch(o.by, o.binding), {});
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
    case 'flamsteed': return row(key, `flamsteed.${o.by}`, { designation: flamsteedText(o.flamsteed) });
    case 'seed-hip': return row(key, HIP_SEED_BRANCHES[o.by], { entry: o.entry, evidence: o.evidence });
    case 'seed-hip-queued': return row(key, PAIR_REVIEW_BRANCHES[o.reason], { entries: o.entries.join('|'), evidence: o.evidence });
    case 'seed-hd': return row(key, hdSeedBranch(o.why), { hd: String(o.hd), holder: o.holder ?? '' });
    case 'cns5-covered': return row(key, 'cns5-covered', { gl: o.gl, seeded: o.seeded, ...(o.sourceId === null ? {} : { source_id: o.sourceId }) });
    case 'v70a-listed': return row(key, V70A_LISTED_BRANCHES[o.reason], { name: o.name, comp: o.comp, evidence: o.evidence });
    case 'seed-gl': return row(key, glSeedBranch(o.by), { gl: o.gl });
    default: {
      const unmapped: never = o;
      throw new Error(`membership outcome with no row mapping: ${JSON.stringify(unmapped)}`);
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
  flips: LabelFlip[];
  pairReview: PairReviewRow[];
  v70aListed: V70aListedRow[];
}

export function membershipLedgers(
  rows: readonly LineageRow[], identity: ReadonlyMap<string, IdentityRow>,
): MembershipLedgers {
  const additionReasons = new Map<string, AdditionReason>(ADDITION_REASONS.flatMap(
    (r) => ADDITION_BINDING_CLASSES.map((c) => [MEMBERSHIP_CODES.code(additionAdmitBranch(r, c)), r] as const),
  ));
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

  const pairReviews = invert(PAIR_REVIEW_BRANCHES);
  const v70aListings = invert(V70A_LISTED_BRANCHES);
  const out: MembershipLedgers = {
    ledger: [], bindingReview: [], flips: [], pairReview: [], v70aListed: [],
  };
  const review = new Map<string, BindingReviewRow>();
  const reviewRow = (verdict: BindingReviewVerdict, cells: BindingReviewCells): BindingReviewRow => (
    Object.fromEntries(BINDING_REVIEW_COLUMNS.map((c) => [c, c === 'verdict' ? verdict : cells[c]])) as BindingReviewRow
  );
  for (const r of rows) {
    const addition = additionReasons.get(r.code);
    const flip = flipBranches.get(r.code);
    const queue = queued.get(r.code);
    const disposal = disposed.get(r.code);
    const pairReview = pairReviews.get(r.code);
    const listing = v70aListings.get(r.code);
    if (pairReview !== undefined) {
      const { entries } = paramsAs(r, pairReview[1]);
      out.pairReview.push({ ...tuple(of(r.key)), entries: entries.split('|'), reason: pairReview[0] });
    } else if (listing !== undefined) out.v70aListed.push({ ...paramsAs(r, listing[1]), reason: listing[0] });
    else if (addition !== undefined) out.ledger.push({ ...tuple(of(r.key)), reason: addition });
    else if (r.code === MEMBERSHIP_CODES.code('component')) {
      const { designation } = paramsAs(r, 'component');
      out.ledger.push({ ...tuple(of(r.key)), reason: `${COMPONENT_REASON_PREFIX}${designation}` });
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
  | `labelOverlaySilent.${LabelField}`
  | 'sharedDesignations'
  | 'rowsWithHdAlt'
  | 'rowsWithHrAlt'
  | 'flamsteedRefusals',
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
  const seededAdmits = sum(SEED_ADMISSION);
  const additionsByReason = Object.fromEntries(ADDITION_REASONS.map(
    (r) => [r, sum(additionAdmission(r))],
  )) as Record<AdditionReason, number>;
  const additions = ADDITION_REASONS.reduce((total, r) => total + additionsByReason[r], 0);
  const magnitudeRows = sum(MAGNITUDE_ADMISSION);
  const admittedAs = (c: PrimariesBindingClass): number => sum(SEED_ADMITTERS.map((by) => seedAdmitBranch(by, c))) + (c === 'reviewed' ? 0 : sum(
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
    manifestRows: seededAdmits + additions + magnitudeRows,
    derivation,
    spineLeads,
    ownCandidates: Object.fromEntries(Object.entries(OWN_CANDIDATE_BRANCHES).map(([r, b]) => [r, n(b)])) as Record<OwnCandidateReason, number>,
    additionLeads,
    seededAdmits,
    additionsByReason,
    bindingByClass,
    additions,
    magnitudeRows,
    reviewByVerdict,
    reviewRows: BINDING_REVIEW_VERDICTS.reduce((total, v) => total + reviewByVerdict[v], 0),
    dispositions: Object.fromEntries(BINDING_DISPOSITIONS.map(
      (d) => [d, sum(DISPOSITION_QUEUES.map((q): LiveBranch => `disposition.${d}.${q}`))],
    )) as Record<BindingDisposition, number>,
  };
}

export function membershipSummary(counts: MembershipCounts, derived: MembershipDerivedCounts): string {
  const n = countOf(counts);
  const t = membershipTotals(counts);
  const list = <K extends string>(keys: readonly K[], of: (k: K) => number): string => keys.map((k) => `${k} ${of(k)}`).join(', ');
  const lines = [
    `manifest: ${t.manifestRows} rows — ${t.seededAdmits} seeded, `
      + `${t.additions} admitted (${list(ADDITION_REASONS, (r) => t.additionsByReason[r])}), `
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
    `seeding: ${list(GL_RUNGS, (r) => n(glSeedBranch(r)))} GJs; V/70A rows founding no record: ${list(V70A_LISTED_REASONS, (r) => n(V70A_LISTED_BRANCHES[r]))}; `
      + `${derived.sharedDesignations} designations on two rows; ${derived.rowsWithHdAlt} rows with an HD alias, ${derived.rowsWithHrAlt} with an HR alias`,
    `unattested cells: ${list(UNATTESTED_CELLS, (c) => n(UNATTESTED_BRANCHES[c]))}; `
      + `Flamsteed numbers: ${list(FLAMSTEED_SOURCES, (by) => n(`flamsteed.${by}`))}`,
    `label merge: ${derived.labelNoOverlayEntry} spine rows have no overlay entry at all (${n('binding.ships-none')} ship no `
      + `source; the rest ship one absent from both cross-walks), including ${n('overlay.bright.no-entry')} of `
      + `${n('overlay.bright.no-entry') + n('overlay.bright.entry')} rows at V <= ${BRIGHT_TIER_MAG_CEILING}. Those labels are the seeds', not the overlay's.`,
  ];
  for (const field of LABEL_FIELDS) {
    const of = (d: LabelDisposition): number => (dispositionFields(d).includes(field) ? n(labelBranch(d, field)) : 0);
    const covered = derived[`labelAgree.${field}`];
    const keyed = covered + of('overlay-wins') + derived[`labelOverlaySilent.${field}`];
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
