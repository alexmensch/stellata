// The classic-ID overlay's label merge: overlay ∪ spine per identifier, with
// the collision guard and the curated overrides. See README.md#the-label-merge--overlay--spine-per-identifier
// and /docs/catalog-driver.md#4-how-hd-reaches-gaia.
import { starDesignations } from '../../../sid/sid-pure';
import type { Declared } from '../../../util/sources/source';
import { intCell, readTable, textCell } from '../../../util/tsv/table-pure';
import { closePairHdVerdict, type ClosePairWitnesses } from '../../simbad/close-pair-hd-pure';
import type { SpineRow } from '../../spine/inherited-spine-pure';
import {
  glieseCellKey,
  glieseComponent,
  glieseNumber,
  OVERLAY_VALUE_SEPARATOR,
  type ClassicIdOverlay,
  type OverlayEntry,
} from '../classic-id-overlay-pure';
import { ascending } from '../../../../src/astro-core/order-pure';

export const LABEL_FIELDS = ['hip', 'hd', 'hr', 'gl', 'flam'] as const;
export type LabelField = (typeof LABEL_FIELDS)[number];

/** Per-identifier count partition, one bucket per merged field. */
export type LabelPartition = Record<LabelField, number>;

export function emptyLabelPartition(): LabelPartition {
  return { hip: 0, hd: 0, hr: 0, gl: 0, flam: 0 };
}

/** The mutable identifier subset of a catalog record the merge writes. `Star`
 *  satisfies it structurally, so the merge stays free of the stars-parse
 *  import. `bayer` is deliberately absent: IV/27A spells Bayer letters "alf"
 *  where the spine spells them "Alp", and choosing between the two is the
 *  naming ladder's gate (docs/star-naming.md), not this join's. */
export interface LabelMergeRecord {
  /** The Tycho-2 entry the close-pair rule asks its witnesses about; the merge never writes it. */
  readonly tyc: string | null;
  gaiaSourceId: string | null;
  hip: number | null;
  hd: number | null;
  hr: number | null;
  gl: string | null;
  flam: number | null;
  /** Written by the merge, never read by it: the further values of an
   *  ambiguous designation the single-valued field above cannot hold. */
  hdAlt: number[];
  hrAlt: number[];
}

export const LABEL_DISPOSITIONS = [
  'added',
  'overlay-wins',
  'override-spine',
  'override-value',
  'close-pair',
  'suppressed-collision',
  'extra-alias',
  'extra-sibling-rendered',
  'extra-dropped',
] as const;
export type LabelDisposition = (typeof LABEL_DISPOSITIONS)[number];

/** The fields with an alias list (`writeAlt`). */
export const ALIAS_FIELDS = ['hd', 'hr'] as const satisfies readonly LabelField[];
export type AliasField = (typeof ALIAS_FIELDS)[number];
/** The dispositions only HD and HR reach: the alias lists', and the close-pair rule's. */
export const HD_HR_DISPOSITIONS = ['close-pair', 'extra-alias', 'extra-sibling-rendered'] as const satisfies readonly LabelDisposition[];
export type HdHrDisposition = (typeof HD_HR_DISPOSITIONS)[number];

/** A record's alias fields: each a displayed value and the further values it answers to. */
export type AliasCells = Pick<LabelMergeRecord, 'hd' | 'hdAlt' | 'hr' | 'hrAlt'>;

/** Every value an alias field answers to, the displayed one first. */
export function aliasValues(r: AliasCells, field: AliasField): number[] {
  const [shown, alt] = field === 'hd' ? [r.hd, r.hdAlt] : [r.hr, r.hrAlt];
  return shown === null ? [...alt] : [shown, ...alt];
}

/** The record with the field answering to `values`: the first displayed, the rest as aliases. */
export function withAliasValues<R extends AliasCells>(r: R, field: AliasField, values: readonly number[]): R {
  const shown = values[0] ?? null;
  const alt = values.slice(1);
  return field === 'hd' ? { ...r, hd: shown, hdAlt: alt } : { ...r, hr: shown, hrAlt: alt };
}

/** The fields a disposition can be written on. */
export function dispositionFields(d: LabelDisposition): readonly LabelField[] {
  return (HD_HR_DISPOSITIONS as readonly string[]).includes(d) ? ALIAS_FIELDS : LABEL_FIELDS;
}

/** One row of the committed review queue — every place the merge's output
 *  departs from the spine's labels, plus the values a single-valued field could
 *  not carry. The queue is therefore the COMPLETE delta. Sort by `disposition`
 *  to read it as a review list — `overlay-wins`, `close-pair` and the two
 *  `override-*` rows are the adjudications, `added` rows are monotone coverage gains. */
export interface LabelFlip {
  sourceId: string;
  label: string;
  field: LabelField;
  spine: string;
  overlay: string;
  /** The value this row is ABOUT, which is what the record took only where the
   *  disposition writes: on an `extra-alias` / `extra-dropped` row it is the
   *  value the field did not take, and the record carries `spine`. */
  applied: string;
  disposition: LabelDisposition;
}

/** The merge's coverage partition: see README.md#what-the-merge-compares-values-on. */
export interface LabelMergeCounts {
  /** Records the overlay has no row for at all — the spine backstop's reach
   *  (`/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority`). */
  labelNoOverlayEntry: number;
  /** Spine value confirmed by the overlay; the spine's own spelling is kept. */
  labelAgree: LabelPartition;
  /** Spine value kept because the overlay asserts none for this identifier —
   *  including every record it has no row for. */
  labelSpineOnly: LabelPartition;
}

export function emptyLabelMergeCounts(): LabelMergeCounts {
  return {
    labelNoOverlayEntry: 0,
    labelAgree: emptyLabelPartition(),
    labelSpineOnly: emptyLabelPartition(),
  };
}

/** CNS5's `gj` cell as the record's display string. CNS5 *is* the GJ
 *  catalogue, so its numbers print with its own prefix; wherever the two agree
 *  the record keeps whatever the spine printed, and search dispatch accepts
 *  either spelling. */
export function formatGlieseDisplay(cell: string): string {
  return `GJ ${cell}`;
}

const glieseKey = (value: string): string => glieseNumber(value) ?? value;
const glieseIdentity = (value: string): string => glieseCellKey(value) ?? value;

function flamsteedNumber(cell: string): number | null {
  const m = /^(\d+)/.exec(cell.trim());
  return m ? Number(m[1]) : null;
}

/** How one identifier is read off a record, proposed from the overlay, and
 *  compared across the two catalogues' conventions. One table drives every
 *  field so the merge rule is stated exactly once. */
interface FieldSpec {
  field: LabelField;
  read: (r: LabelMergeRecord) => string | null;
  write: (r: LabelMergeRecord, value: string) => void;
  /** Overlay candidates in the record's own representation, best first. */
  candidates: (e: OverlayEntry) => string[];
  /** Comparison key — the two conventions normalised onto one form. */
  same: (value: string) => string;
  /** Ownership key, where `same` is deliberately coarser than the designation
   *  a value would key. `gl` states it because two components of one system
   *  share a number: the collision guard has to weigh `GJ 9490B` against its
   *  sibling's `GJ 9490A`, or a flipped component letter landing on the
   *  sibling's own spelling reads as an ambiguity the spine already had and
   *  the guard waves it through. */
  identity?: (value: string) => string;
  /** Whether an overlay candidate CONFIRMS the record's own value, where key
   *  equality is too coarse to say. `gl` states it because the key drops the
   *  component letter: two spellings of one component agree, two different
   *  components of one system disagree, and a system-level candidate against a
   *  component cell is neither — it makes no claim the cell can contradict, so
   *  the HD-route precedence (/docs/catalog-driver.md#4-how-hd-reaches-gaia) must not fire on it. */
  confirms?: (candidate: string, spine: string) => boolean;
  /** Where the values the single-valued field cannot hold go, or null where
   *  the field has nowhere to put them. Null is what separates the two extra
   *  dispositions: a carried value stays searchable and keys the same-as
   *  class, a dropped one is a label the record will not answer to. */
  writeAlt: ((r: LabelMergeRecord, values: readonly string[]) => void) | null;
}

function numericSpec(
  field: 'hip' | 'hd' | 'hr',
  candidates: (e: OverlayEntry) => readonly number[],
  writeAlt: FieldSpec['writeAlt'] = null,
): FieldSpec {
  return {
    field,
    read: (r) => {
      const v = r[field];
      return v === null ? null : String(v);
    },
    write: (r, value) => {
      r[field] = Number(value);
    },
    candidates: (e) => [...candidates(e)].sort(ascending).map(String),
    same: (value) => value,
    writeAlt,
  };
}

export const LABEL_FIELD_SPECS: readonly FieldSpec[] = [
  numericSpec('hip', (e) => e.hip),
  numericSpec('hd', (e) => e.hd, (r, values) => {
    r.hdAlt = values.map(Number);
  }),
  numericSpec('hr', (e) => e.hr, (r, values) => {
    r.hrAlt = values.map(Number);
  }),
  {
    field: 'gl',
    read: (r) => r.gl,
    write: (r, value) => {
      r.gl = value;
    },
    writeAlt: null,
    candidates: (e) => [...e.gj].sort().map(formatGlieseDisplay),
    same: glieseKey,
    identity: glieseIdentity,
    confirms: (candidate, spine) => {
      if (glieseKey(candidate) !== glieseKey(spine)) return false;
      const proposed = glieseComponent(candidate);
      const held = glieseComponent(spine);
      return proposed === null || held === null || proposed === held;
    },
  },
  {
    field: 'flam',
    read: (r) => (r.flam === null ? null : String(r.flam)),
    write: (r, value) => {
      r.flam = Number(value);
    },
    writeAlt: null,
    candidates: (e) => {
      const nums = e.flamsteed
        .map(flamsteedNumber)
        .filter((n): n is number => n !== null);
      return [...new Set(nums)].sort(ascending).map(String);
    },
    same: (value) => value,
  },
];

const specOf = (field: LabelField): FieldSpec => LABEL_FIELD_SPECS.find((s) => s.field === field)!;

/** A curated decision for one record's one identifier: an explicit value, or
 *  an empty value meaning "keep the spine's". Same escape-hatch shape as
 *  `data/simbad/wds_xids_overrides.tsv` — a mechanical rule with a reviewed
 *  exception list beats a rule with the exceptions written into it. */
export type LabelOverrides = Map<string, string | null>;

export function overrideKey(sourceId: string, field: LabelField): string {
  return `${sourceId}\t${field}`;
}

const LABEL_OVERRIDE_COLUMNS = ['gaia_source_id', 'field', 'value'] as const;

export function parseLabelOverridesTsv(text: string, from: Declared): LabelOverrides {
  const out: LabelOverrides = new Map();
  for (const row of readTable({ ...from, columns: LABEL_OVERRIDE_COLUMNS, comments: true }, text)) {
    if (row.text('gaia_source_id') === null || row.text('field') === null) {
      row.failIncompletePair('gaia_source_id', 'field');
    }
    out.set(overrideKey(row.requiredSourceId('gaia_source_id'), row.oneOf('field', LABEL_FIELDS)), row.text('value'));
  }
  return out;
}

/** A spine row's inherited labels as the merge's record, keyed on the binding
 *  the caller derived for it. The binding is a parameter rather than the row's
 *  own `gaia_source_id` cell because the two part company on 800-odd rows: the
 *  manifest derives the binding from committed evidence alone
 *  (`../../membership/binding/README.md#the-four-sources-in-precedence-order`),
 * and labels keyed on that cell would name a source the record is no
 *  longer bound to. */
export function spineLabelMergeRecord(
  row: SpineRow, gaiaSourceId: string | null,
): { record: LabelMergeRecord; label: string } {
  return {
    record: {
      tyc: textCell(row.tyc),
      gaiaSourceId,
      hip: intCell(row.hip),
      hd: intCell(row.hd),
      hr: intCell(row.hr),
      gl: textCell(row.gl),
      flam: intCell(row.flam),
      hdAlt: [],
      hrAlt: [],
    },
    label: labelForReview({
      proper: textCell(row.proper),
      hip: intCell(row.hip),
      hd: intCell(row.hd),
      gaiaSourceId,
    }),
  };
}

/** How a record names itself in the review queue, read off its PRE-merge
 *  identifiers so a row reads as the star the reviewer is being asked about
 *  rather than as whatever the merge made of it. */
export function labelForReview(fields: {
  proper: string | null;
  hip: number | null;
  hd: number | null;
  gaiaSourceId: string | null;
}): string {
  const named = [
    fields.proper,
    fields.hip === null ? null : `HIP ${fields.hip}`,
    fields.hd === null ? null : `HD ${fields.hd}`,
  ].filter((p): p is string => p !== null);
  return named.length > 0 ? named.join(' / ') : `Gaia ${fields.gaiaSourceId}`;
}

/** Which SID designation namespace an identifier keys, per `/docs/sid.md#3-designation-namespaces`.
 *  A Flamsteed number keys none: it is a display designation the search index
 *  carries, never an identity key. */
function designationFor(field: LabelField, value: string): string | null {
  if (field === 'flam') return null;
  const empty = {
    isSol: false, hip: null, hd: null, hr: null, gl: null,
    hdAlt: [], hrAlt: [], gaiaSourceId: null, syntheticId: null,
  };
  const fields = field === 'gl'
    ? { ...empty, gl: value }
    : { ...empty, [field]: Number(value) };
  return starDesignations(fields)[0] ?? null;
}

/** What the disposition does to the record's designation set: whether it puts
 *  the queue's value on the record, and whether the spine's value leaves. The
 *  two part company on `extra-alias`, which adds a second designation without
 *  displacing the first. Total over the union, so a new disposition has to be
 *  classified here before anything reading the queue compiles. */
const DISPOSITION_EFFECT: Record<
  LabelDisposition,
  { adds: boolean; removesSpine: boolean }
> = {
  added: { adds: true, removesSpine: true },
  'overlay-wins': { adds: true, removesSpine: true },
  'override-value': { adds: true, removesSpine: true },
  'close-pair': { adds: true, removesSpine: true },
  'override-spine': { adds: false, removesSpine: false },
  'suppressed-collision': { adds: false, removesSpine: false },
  'extra-alias': { adds: true, removesSpine: false },
  'extra-sibling-rendered': { adds: false, removesSpine: false },
  'extra-dropped': { adds: false, removesSpine: false },
};

/** The rows that change a label: the rule can settle a cell on the value the spine already prints. */
const labelChanges = (flips: readonly LabelFlip[]): LabelFlip[] => flips.filter((f) => f.applied !== f.spine);

/** Net designation change the queue describes, as a multiset delta. Applying
 *  it to the spine's designation tally must reproduce the built catalogue's —
 *  the equality that keeps "every SID is preserved by construction" checkable
 *  once the labels stop being the spine's verbatim. */
export function labelFlipDesignationDelta(
  flips: readonly LabelFlip[],
): Map<string, number> {
  const delta = new Map<string, number>();
  const move = (designation: string | null, by: number): void => {
    if (designation === null) return;
    delta.set(designation, (delta.get(designation) ?? 0) + by);
  };
  for (const designation of spineDesignationsRemovedBy(flips)) move(designation, -1);
  for (const flip of labelChanges(flips)) {
    if (!DISPOSITION_EFFECT[flip.disposition].adds) continue;
    move(designationFor(flip.field, flip.applied), +1);
  }
  return delta;
}

/** UNNETTED, where the delta above cancels a removal against an addition that
 *  lands the same designation on another record — exactly what a same-as class
 *  cares about and exactly what a ledger canonical key does not, its row
 *  resolving through the record it was keyed on
 *  (`../../spine/README.md#the-swap-parity-ledger`). */
export function spineDesignationsRemovedBy(flips: readonly LabelFlip[]): string[] {
  const removed: string[] = [];
  for (const flip of labelChanges(flips)) {
    if (!DISPOSITION_EFFECT[flip.disposition].removesSpine || flip.spine === '') continue;
    const designation = designationFor(flip.field, flip.spine);
    if (designation !== null) removed.push(designation);
  }
  return removed;
}

/** What the close-pair rule reads: README.md#the-close-pair-rule. */
export interface ClosePairRule {
  readonly witnesses: ClosePairWitnesses;
  /** V/50's HR for each HD it prints. */
  readonly hdHr: ReadonlyMap<number, number>;
}

export interface LabelMergeInput<R extends LabelMergeRecord> {
  records: readonly R[];
  /** Review-queue label per record, same index space as `records`. */
  labels: readonly string[];
  overlay: ClassicIdOverlay;
  overrides: LabelOverrides;
  closePair: ClosePairRule;
  /** Source_ids whose `multiples.tsv` system names more than one component, so
   *  a second HD naming the pair's other component has a record of its own to
   *  belong to (README.md#an-alias-stops-at-the-blend). Promotion only ever renders a
   *  secondary that exists as a member row, so this over-approximates the
   *  rendered set by design — withholding one alias too many is reviewable,
   *  leaving one on the wrong record is not. */
  siblingRenderedSourceIds: ReadonlySet<string>;
  /** see README.md#the-collision-guard */
  hipsHeldElsewhere: ReadonlySet<number>;
}

export interface LabelMergeResult {
  counts: LabelMergeCounts;
  flips: LabelFlip[];
}

interface Proposal {
  recordIdx: number;
  spec: FieldSpec;
  spine: string | null;
  candidates: string[];
  /** The overlay value the merge intends to write; null where the spine's own
   *  value stands (it agreed, or the guard withheld the proposal). */
  value: string | null;
  /** What settled the cell over the overlay and the spine; such a value is exempt from the guard and leaves no extras. */
  decidedBy: 'curated' | 'close-pair' | null;
  suppressed: boolean;
  /** Set by `partitionExtras`: the candidates the field cannot display, split
   *  by what becomes of each. Disjoint, and together they are every extra. */
  aliasExtras: string[];
  siblingExtras: string[];
  droppedExtras: string[];
}

/** What the overlay alone would make of one cell: `value` is null where the spine's own stands. */
function overlayProposal(
  spec: FieldSpec, r: LabelMergeRecord, entry: OverlayEntry | undefined,
): Pick<Proposal, 'spine' | 'candidates' | 'value'> {
  const spine = spec.read(r);
  const candidates = entry === undefined ? [] : spec.candidates(entry);
  const agrees = spine !== null && candidates.some((c) => confirmsValue(spec, c, spine));
  return { spine, candidates, value: agrees ? null : candidates[0] ?? null };
}

/** The override row that takes a record out of the close-pair rule. */
const holdRow = (r: LabelMergeRecord): string =>
  `hold it with an empty hd row for ${r.gaiaSourceId} in classic_id_overrides.tsv`;

const NO_MOVES: ReadonlyMap<LabelField, string> = new Map();

/** The HD and HR the close-pair rule puts on a record in place of the ones it would ship: README.md#the-close-pair-rule. */
function closePairMoves(
  r: LabelMergeRecord, entry: OverlayEntry | undefined, { witnesses, hdHr }: ClosePairRule,
): ReadonlyMap<LabelField, string> {
  const wouldShip = (field: 'hd' | 'hr'): number | null => {
    const { spine, value } = overlayProposal(specOf(field), r, entry);
    const shown = value ?? spine;
    return shown === null ? null : Number(shown);
  };
  const hd = wouldShip('hd');
  if (hd === null) return NO_MOVES;
  const verdict = closePairHdVerdict({ tyc: r.tyc, gaiaSourceId: r.gaiaSourceId, hd }, witnesses);
  if (verdict.kind !== 'move') return NO_MOVES;
  const moves = new Map<LabelField, string>([['hd', String(verdict.hd)]]);
  const hr = wouldShip('hr');
  const paired = hdHr.get(verdict.hd);
  if (paired === undefined && hr !== null) {
    throw new Error(`close-pair rule: ${r.tyc} moves to HD ${verdict.hd}, which V/50 pairs with no HR, and would ship HR ${hr}: hold it in classic_id_overrides.tsv`);
  }
  if (paired !== undefined && paired !== hr) moves.set('hr', String(paired));
  return moves;
}

/** Rewrites each record's inherited labels IN PLACE. Union semantics: the
 *  overlay adds identifiers the spine lacks and wins where the two disagree,
 *  but never removes one it has no opinion on — the spine is the backstop for
 *  a double-digit fraction of every label, not a rare fallback.
 *
 *  Two passes: the collision guard can only be scored against the post-merge
 *  assignment. */
export function mergeClassicIdLabels<R extends LabelMergeRecord>(
  input: LabelMergeInput<R>,
): LabelMergeResult {
  const { records, labels, overlay, overrides, closePair, siblingRenderedSourceIds, hipsHeldElsewhere } = input;
  const counts = emptyLabelMergeCounts();
  const flips: LabelFlip[] = [];
  const proposals: Proposal[] = [];
  const curated = (r: R, field: LabelField): string | null | undefined =>
    (r.gaiaSourceId === null ? undefined : overrides.get(overrideKey(r.gaiaSourceId, field)));

  records.forEach((r, recordIdx) => {
    const entry = r.gaiaSourceId === null ? undefined : overlay.get(r.gaiaSourceId);
    if (entry === undefined) counts.labelNoOverlayEntry++;
    const moves = curated(r, 'hd') === undefined ? closePairMoves(r, entry, closePair) : NO_MOVES;
    for (const spec of LABEL_FIELD_SPECS) {
      const { spine, candidates, value } = overlayProposal(spec, r, entry);
      const override = curated(r, spec.field);
      const moved = override === undefined ? moves.get(spec.field) : undefined;
      if (override === undefined && moved === undefined && candidates.length === 0) {
        if (spine !== null) counts.labelSpineOnly[spec.field]++;
        continue;
      }
      proposals.push({
        recordIdx,
        spec,
        spine,
        candidates,
        value: override !== undefined ? override : moved ?? value,
        decidedBy: override !== undefined ? 'curated' : moved !== undefined ? 'close-pair' : null,
        suppressed: false,
        aliasExtras: [], siblingExtras: [], droppedExtras: [],
      });
    }
  });

  const hipSpec = specOf('hip');
  applyCollisionGuard(records, proposals, [...hipsHeldElsewhere].map((hip) => cellKey(hipSpec, String(hip))));
  requireUnheldMoves(records, labels, proposals);
  requireSettledHds(records, labels, proposals, closePair.witnesses);
  partitionExtras(records, proposals, siblingRenderedSourceIds);

  for (const p of proposals) {
    const { spec, spine, candidates } = p;
    const field = spec.field;
    const record = records[p.recordIdx];
    const sourceId = record.gaiaSourceId ?? '';
    const overlayCell = candidates.join(OVERLAY_VALUE_SEPARATOR);
    const pushFlip = (applied: string, disposition: LabelDisposition): void => {
      flips.push({
        sourceId,
        label: labels[p.recordIdx],
        field,
        spine: spine ?? '',
        overlay: overlayCell,
        applied,
        disposition,
      });
    };

    if (p.value !== null) spec.write(record, p.value);

    if (p.decidedBy === 'close-pair') {
      pushFlip(p.value!, 'close-pair');
    } else if (p.decidedBy === 'curated') {
      pushFlip(p.value ?? spine ?? '', p.value === null ? 'override-spine' : 'override-value');
    } else if (p.suppressed) {
      pushFlip(spine ?? '', 'suppressed-collision');
    } else if (p.value === null) {
      counts.labelAgree[field]++;
    } else if (spine === null) {
      pushFlip(p.value, 'added');
    } else {
      pushFlip(p.value, 'overlay-wins');
    }

    // A single-valued field carries one of an ambiguous designation's several
    // values; `partitionExtras` decided what becomes of the rest.
    if (spec.writeAlt !== null && p.aliasExtras.length > 0) {
      spec.writeAlt(record, p.aliasExtras);
    }
    for (const [extras, disposition] of [
      [p.aliasExtras, 'extra-alias'],
      [p.siblingExtras, 'extra-sibling-rendered'],
      [p.droppedExtras, 'extra-dropped'],
    ] as const) {
      for (const extra of extras) pushFlip(extra, disposition);
    }
  }

  return { counts, flips };
}

const cellKey = (spec: FieldSpec, value: string): string =>
  `${spec.field}:${(spec.identity ?? spec.same)(value)}`;

const confirmsValue = (spec: FieldSpec, candidate: string, spine: string): boolean =>
  spec.confirms === undefined
    ? spec.same(candidate) === spec.same(spine)
    : spec.confirms(candidate, spine);

/** Whether `candidate` names what the record's `held` value names, under the rule the merge applies to `field`. */
export function confirmsLabel(field: LabelField, candidate: string, held: string): boolean {
  return confirmsValue(specOf(field), candidate, held);
}

const tally = (values: Iterable<string>): Map<string, number> => {
  const out = new Map<string, number>();
  for (const v of values) out.set(v, (out.get(v) ?? 0) + 1);
  return out;
};

/** Withhold any proposal that would turn an unambiguous spine designation into
 *  an ambiguous one.
 *
 *  A designation covering more than one record names a catalogue granularity,
 *  so `/docs/sid.md#41-same-as-equivalence-graph` drops it from the same-as graph entirely — it keys no
 *  ledger row. Attaching an identifier a DIFFERENT record already holds off the
 *  spine therefore deletes a working SID key from both records and buys
 *  nothing: the star stays findable under that identifier through the record
 *  that holds it. p Eridani (HIP 7751) is today's case.
 *
 *  Withholding moves the assignment back toward the spine's, which is
 *  collision-free by construction, so the fixpoint converges — but one
 *  withheld proposal can re-expose a value its partner had proposed to vacate
 *  (the four HD mutual swaps), which is why this iterates instead of scoring
 *  once. */
function applyCollisionGuard<R extends LabelMergeRecord>(
  records: readonly R[],
  proposals: readonly Proposal[],
  heldElsewhere: readonly string[],
): void {
  const spineOwners = tally(cellsOf(records, (r, spec) => spec.read(r)));

  // Assignment as the proposals stand: every record's cells with each pending
  // proposal applied. Rebuilt each pass, since withholding one changes it.
  const movers = proposals.filter((p) => p.value !== null && p.decidedBy === null);
  const shipped = shippedCell(proposals);

  for (let pass = 0; ; pass++) {
    const owners = tally([...heldElsewhere, ...cellsOf(records, shipped)]);
    let changed = false;
    for (const p of movers) {
      if (p.value === null) continue;
      const target = cellKey(p.spec, p.value);
      if ((owners.get(target) ?? 0) <= 1) continue;
      // Already ambiguous in the spine: attaching it costs nothing that was
      // not already lost, and the ambiguity policy owns the outcome.
      if ((spineOwners.get(target) ?? 0) > 1) continue;
      p.value = null;
      p.suppressed = true;
      changed = true;
    }
    if (!changed) return;
    if (pass >= LABEL_FIELDS.length) {
      throw new Error(
        'classic-ID label merge: the collision guard did not converge — a ' +
          'withheld proposal keeps re-exposing another record\'s value',
      );
    }
  }
}

/** The guard withholds no close-pair move, so one onto a value another record keeps fails the build here: README.md#the-close-pair-rule. */
function requireUnheldMoves<R extends LabelMergeRecord>(
  records: readonly R[], labels: readonly string[], proposals: readonly Proposal[],
): void {
  const moves = proposals.filter((p) => p.decidedBy === 'close-pair');
  if (moves.length === 0) return;
  const shipped = shippedCell(proposals);
  const spineOwners = tally(cellsOf(records, (r, spec) => spec.read(r)));
  const owners = tally(cellsOf(records, shipped));
  for (const { recordIdx, spec, value } of moves) {
    const target = cellKey(spec, value!);
    if (owners.get(target)! <= 1 || (spineOwners.get(target) ?? 0) > 1) continue;
    const holder = records.findIndex((r, i) => {
      const cell = i === recordIdx ? null : shipped(r, spec, i);
      return cell !== null && cellKey(spec, cell) === target;
    });
    throw new Error(`close-pair rule: ${labels[recordIdx]} moves to ${spec.field} ${value}, which ${labels[holder]} ships: ${holdRow(records[recordIdx])}`);
  }
}

/** Where the guard withheld the overlay's HD the record ships the spine's, which the rule has not judged: README.md#the-close-pair-rule. */
function requireSettledHds<R extends LabelMergeRecord>(
  records: readonly R[], labels: readonly string[], proposals: readonly Proposal[], witnesses: ClosePairWitnesses,
): void {
  for (const p of proposals) {
    if (p.spec.field !== 'hd' || !p.suppressed) continue;
    const r = records[p.recordIdx];
    const verdict = closePairHdVerdict(r, witnesses);
    if (r.hd === null || verdict.kind !== 'move') continue;
    throw new Error(`close-pair rule: ${labels[p.recordIdx]} moves to hd ${verdict.hd}, which the collision guard withheld: ${holdRow(r)}`);
  }
}

/** The field's `writeAlt` is only the first of the gates.
 *
 *  An alias also has to clear the collision guard's own rule, which
 *  `applyCollisionGuard` cannot apply for it: aliases are not display cells, so
 *  the guard's tally never sees them, and an alias equal to a value another
 *  record DISPLAYS would go ambiguous under `/docs/sid.md#41-same-as-equivalence-graph` and cost both
 *  records the key. Such a value is withheld to `extra-dropped`. */
function partitionExtras<R extends LabelMergeRecord>(
  records: readonly R[],
  proposals: readonly Proposal[],
  siblingRenderedSourceIds: ReadonlySet<string>,
): void {
  /** Candidates the field will not display, deduplicated on the comparison key
   *  so one overlay cell repeating a value cannot propose it twice. */
  const extrasOf = (p: Proposal): string[] => {
    const applied = p.value ?? p.spine;
    const appliedKey = applied === null ? null : p.spec.same(applied);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const candidate of p.candidates) {
      const key = p.spec.same(candidate);
      if (key === appliedKey || seen.has(key)) continue;
      seen.add(key);
      out.push(candidate);
    }
    return out;
  };

  const active = proposals.filter((p) => !p.suppressed && p.decidedBy === null);
  const spineOwners = tally(cellsOf(records, (r, spec) => spec.read(r)));
  const displayOwners = tally(cellsOf(records, shippedCell(proposals)));
  const aliasProposed = tally(
    active.flatMap((p) => (p.spec.writeAlt === null ? [] : extrasOf(p).map((e) => cellKey(p.spec, e)))),
  );

  for (const p of active) {
    const extras = extrasOf(p);
    if (p.spec.writeAlt === null) {
      p.droppedExtras = extras;
      continue;
    }
    const sourceId = records[p.recordIdx].gaiaSourceId;
    for (const extra of extras) {
      const key = cellKey(p.spec, extra);
      const claims = (displayOwners.get(key) ?? 0) + (aliasProposed.get(key) ?? 0);
      if (sourceId !== null && siblingRenderedSourceIds.has(sourceId)) {
        p.siblingExtras.push(extra);
      } else if (claims > 1 && (spineOwners.get(key) ?? 0) <= 1) {
        p.droppedExtras.push(extra);
      } else {
        p.aliasExtras.push(extra);
      }
    }
  }
}

/** The value a record ships for a field as the proposals stand. */
function shippedCell(proposals: readonly Proposal[]): (r: LabelMergeRecord, spec: FieldSpec, i: number) => string | null {
  const byCell = new Map(proposals.map((p) => [`${p.recordIdx}\t${p.spec.field}`, p]));
  return (r, spec, i) => byCell.get(`${i}\t${spec.field}`)?.value ?? spec.read(r);
}

/** Every record's cell per field, as comparison keys, skipping the fields a
 *  record has no value for. */
function cellsOf<R extends LabelMergeRecord>(
  records: readonly R[],
  value: (r: R, spec: FieldSpec, i: number) => string | null,
): string[] {
  const out: string[] = [];
  records.forEach((r, i) => {
    for (const spec of LABEL_FIELD_SPECS) {
      const v = value(r, spec, i);
      if (v !== null) out.push(cellKey(spec, v));
    }
  });
  return out;
}
