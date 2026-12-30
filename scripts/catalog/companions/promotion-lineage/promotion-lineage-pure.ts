// Companion promotion as a lineage stage: its reason codes, the one serialiser over RowOutcome, its count summary, and the identity rows of the records it mints and the rows it removes. See README.md.

import { carriesOwnId } from '../../../binaries/identifier-stars/identifier-stars-pure';
import { MULTIPLES_ROW_KEY } from '../../../binaries/multiples-row-key-pure';
import { starDesignations, synthDesignation } from '../../../sid/sid-pure';
import { rowKeyText, sourceRowRefText } from '../../../util/sources/row-ref-pure';
import { identityRow, recordKeyCells, type IdentityRow } from '../../lineage/identity/identity-pure';
import {
  lineageInvariant, namedExceptionsInvariant, NO_EXCEPTIONS, type LineageInvariant,
} from '../../lineage/invariants/lineage-invariant-pure';
import { sortUtf8, stageRow, type LineageParams, type LineageRow } from '../../lineage/lineage-row-pure';
import { optional, textParam } from '../../lineage/reason-codes/code-params-pure';
import { formatPartition } from '../../../util/counts/tally-pure';
import { codeEffects, outcomeCode, retired, stageCodes, withParams, type StageCounts } from '../../lineage/reason-codes/reason-codes-pure';
import type { NamedStar } from '../../parse/stars-parse';
import { AV_PARAM_DECIMALS, dustParams, EDENHOFER_AV_PHRASE } from '../../photometry/brightness-colour-lineage-pure';
import { ABSMAG_PARAM_DECIMALS, radiusRouteParams, type RadiusRouteParams } from '../../spectral/size-lineage-pure';
import { companionAbsmagIsObserved, companionCiIsObservedVia } from '../companion-dust-pure';
import type { CitedMotion } from '../../distance/space-motion';
import type { MultiplesTsvRow } from '../multiples-row';
import type { PlaceWitness } from '../placement/placement';
import type { StillMemberOutcome } from '../post-passes/system-motion';
import type {
  CompanionAbsmagSource, CompanionCiVia, HeldRecordBrightness, LitBrightness, MintedAdjustment, PromotedRow, PromotionStats, RecordRewrite, RecuratedBrightness, RowOutcome, SizingPass, SystemMotions,
} from '../promotion-outcome';
import { PROMOTION_LINEAGE } from '../../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { Unsorted } from '../../record/record-phase';

export const PROMOTION_LINEAGE_BUDGET = { gzipBytes: 2_100_000, writeMs: 10_000 };

const BRIGHTNESS_CODES = {
  dmag_imputed: 'dmag-imputed', own: 'own', wds_mag: 'wds-mag', spectral: 'spectral',
  anchor_collocated: 'anchor-collocated', no_light: 'unlit',
} as const satisfies Record<CompanionAbsmagSource, string>;

const COLOUR_CODES = {
  own: 'colour.own', spectral_derived: 'colour.spectral-derived', none: 'colour.none',
} as const satisfies Record<CompanionCiVia, string>;

const PLACE_CODES = {
  'place.own-fit': withParams(outcomeCode('2026-12-30', 'The minted record sits where its row\'s own Gaia or Hipparcos fit measured it.'), {}),
  'place.orbit': withParams(outcomeCode('2026-12-30', 'The minted record sits off its pair\'s primary by the pair\'s orbit, evaluated at its separation\'s epoch.'), {}),
  'place.wds-pair': withParams(outcomeCode('2026-12-30', 'The minted record sits off its pair\'s primary by the pair\'s WDS separation and position angle.'), {}),
  'place.root-offset': withParams(outcomeCode('2026-12-30', 'The minted record sits off a placed star of its system by the row\'s own offset from it, composed over the system\'s WDS pairs.'), {}),
} as const satisfies Record<`place.${PlaceWitness}`, unknown>;

const FACET_CODES = {
  'brightness.dmag-imputed': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is its anchor\'s absolute magnitude plus the pair\'s magnitude difference.'),
  'brightness.own': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is the row\'s own photometry.'),
  'brightness.wds-mag': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is the row\'s own WDS magnitude at the system\'s distance.'),
  'brightness.spectral': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is its per-component spectral type\'s absolute magnitude.'),
  'brightness.inherited-twin': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is the primary\'s inherited magnitude, kept because the pair has a renderable orbit.', 'none', retired('2026-12-10')),
  'brightness.no-light': outcomeCode('2026-12-10', 'The pair has a renderable orbit but the row carries only its system\'s light, so the minted record is a no-light record: no magnitude, colour, radius or spectral type of its own.', 'none', retired('2026-12-28')),
  'brightness.unlit': withParams(outcomeCode('2026-12-28', 'The pair has a renderable orbit but no source gives the component a brightness of its own, so the minted record is a no-light record: no magnitude, colour, radius or spectral type of its own.'), {}),
  'brightness.anchor-collocated': outcomeCode('2026-11-12', 'The minted record\'s absolute magnitude is its anchor\'s magnitude, the last resort for a pair\'s primary promoted as the anchor\'s companion.'),
  'brightness.blend-split': outcomeCode('2026-11-14', 'The minted record shares its Gaia source with n records in all, whose light it is the blend of, so its absolute magnitude is dimmed by 2.5·log₁₀(n), an equal split.'),
  'brightness.anchor-re-split': outcomeCode('2026-11-14', 'The anchor its magnitude difference is read off was dimmed to remove its members\' light, so the minted record\'s absolute magnitude is re-split from the anchor\'s new one.'),
  'colour.own': outcomeCode('2026-11-14', 'The minted record\'s B−V is the row\'s own observed colour.'),
  'colour.spectral-derived': outcomeCode('2026-11-14', 'The minted record\'s B−V is the intrinsic colour of its spectral class (Ballesteros 2012, /data/papers/index.md#ballesteros2012), the row carrying no colour of its own.'),
  'colour.none': outcomeCode('2026-11-14', 'The minted record has no colour of its own and no derivable spectral class, so it bakes the solar B−V.'),
  'dust.edenhofer2024.absmag-and-ci': outcomeCode('2026-11-14', `${EDENHOFER_AV_PHRASE} at the minted position is subtracted from absmag, and A_V/R_V from the observed B−V.`),
  'dust.edenhofer2024.absmag-only': outcomeCode('2026-11-14', `${EDENHOFER_AV_PHRASE} at the minted position is subtracted from absmag; the B−V is intrinsic, so it is left as it is.`),
  'dust.edenhofer2024.ci-only': outcomeCode('2026-11-14', `${EDENHOFER_AV_PHRASE} at the minted position, as A_V/R_V, is subtracted from the observed B−V; the absmag is its spectral class\'s, intrinsic, so it is left as it is.`),
  'dust.edenhofer2024.not-applied': outcomeCode('2026-11-14', `${EDENHOFER_AV_PHRASE} at the minted position is subtracted from neither value: the absmag is its spectral class\'s and the B−V intrinsic.`),
  'spectral.ms-from-own-absmag': outcomeCode('2026-11-12', 'The minted record\'s spectral class is a main-sequence estimate from its own absolute magnitude, the row\'s type being its primary\'s or blank.'),
  'constellation.split-from-anchor': outcomeCode('2026-11-12', 'The minted record\'s position falls in another IAU constellation than its anchor\'s.'),
  'desig-con.from-anchor': outcomeCode('2026-11-12', 'The adopted record carried no designation constellation and takes its anchor\'s.'),
  'fit.owned': outcomeCode('2026-11-12', 'The refused row carries a per-component fit on an identifier of its own.'),
  ...PLACE_CODES,
};
type Facet = keyof typeof FACET_CODES;

const LAST_SIZED = 'and no later promotion pass re-sized it; params name the radius route and its inputs';

const SIZE_CODES = {
  'size.mint': outcomeCode('2026-11-15', `Promotion sized the minted record from its absolute magnitude and spectral class, ${LAST_SIZED}.`),
  'size.recurated': outcomeCode('2026-11-15', `Re-curation re-derived the held record's radius from its new absolute magnitude, ${LAST_SIZED}.`),
  'size.blend-split': outcomeCode('2026-11-15', `Blend split re-derived the minted record's radius from its split absolute magnitude, ${LAST_SIZED}.`),
  'size.anchor-dimmed': outcomeCode('2026-11-15', `Anchor dimming re-derived the record's radius from its dimmed absolute magnitude, ${LAST_SIZED}.`),
  'size.anchor-re-split': outcomeCode('2026-11-15', `The anchor re-split re-derived the record's radius from its re-split absolute magnitude, ${LAST_SIZED}.`),
} as const satisfies Record<`size.${SizingPass}`, unknown>;
type SizeCode = keyof typeof SIZE_CODES;

const RECURATED = 'Re-curation moved the held record onto its anchor\'s distance and replaced its absolute magnitude with';
const HELD_CODES = {
  'existing.recurated.dmag-imputed': outcomeCode('2026-11-15', `${RECURATED} its anchor's plus the pair's magnitude difference, de-reddened by params.av at its new position, and its B−V by params.ci_via.`),
  'existing.recurated.wds-mag': outcomeCode('2026-11-15', `${RECURATED} the row's own WDS magnitude at the distance it now sits at, de-reddened by params.av at its new position, and its B−V by params.ci_via.`),
  'existing.recurated.spectral': outcomeCode('2026-11-15', `${RECURATED} its spectral class's absolute magnitude, and its B−V by params.ci_via de-reddened by params.av where observed.`),
  'existing.recurated.held': outcomeCode('2026-11-15', 'Re-curation moved the held record onto its anchor\'s distance with no curated brightness, so it keeps its apparent brightness: its absolute magnitude is re-derived across params.from_pc to params.to_pc and the A_V change params.av_from to params.av_to, its B−V untouched.'),
  'existing.anchor-dimmed': outcomeCode('2026-11-15', 'The record anchors members whose light its catalogued magnitude holds, so its absolute magnitude is dimmed to the residual once the light of the members it cites is removed.'),
  'existing.anchor-re-split': outcomeCode('2026-11-15', 'The held record\'s absolute magnitude is re-split by its magnitude difference from the anchor params.record, whose absolute magnitude anchor dimming lowered.'),
};
type HeldCode = keyof typeof HELD_CODES;

const MOTION_CODES = {
  'motion.own': withParams(outcomeCode('2026-12-29', 'The minted record had no anchor with a measured motion to give, so its velocity is its own proper motion from the catalogue params.via, with its radial velocity where one was measured, at the distance it is drawn at.'), { via: textParam() }),

  'motion.lent': withParams(outcomeCode('2026-12-29', 'The record has no usable proper motion, since no catalogue states one or the sanity ceiling refused it, so it takes the velocity of the nearest member of its system that moves, the record it cites.'), {}),
  'motion.unlent.none-moves': withParams(outcomeCode('2026-12-29', 'Neither the record nor any other member of its system has a usable proper motion: no catalogue states one, or the sanity ceiling refused it.'), {}),
  'motion.unlent.beyond-tidal-limit': withParams(outcomeCode('2026-12-29', 'The record has no usable proper motion, since no catalogue states one or the sanity ceiling refused it, and the nearest member of its system that moves, the record it cites, is drawn past the 1 pc tidal limit from it, so it ships none.'), {}),
};

type CuratedSource = Exclude<RecuratedBrightness, 'held'>;
const recuratedCode = (source: CuratedSource) => `existing.recurated.${BRIGHTNESS_CODES[source]}` as const;


const brightnessFacet = (source: CompanionAbsmagSource): BareFacet => `brightness.${BRIGHTNESS_CODES[source]}`;

function dustFacet(b: LitBrightness): Extract<Facet, `dust.${string}`> {
  const absmag = companionAbsmagIsObserved(b.source);
  const ci = companionCiIsObservedVia(b.ci);
  if (absmag) return ci ? 'dust.edenhofer2024.absmag-and-ci' : 'dust.edenhofer2024.absmag-only';
  return ci ? 'dust.edenhofer2024.ci-only' : 'dust.edenhofer2024.not-applied';
}

export const PROMOTION_CODES = stageCodes(PROMOTION_LINEAGE.stage, {
  'dropped.compound-comp': outcomeCode('2026-10-29', 'The row\'s component letter is an unresolved aggregate of components that have rows of their own, so it is not one star.', 'retire'),
  'dropped.beyond-tidal-limit': outcomeCode('2026-10-29', 'Projected at the anchor\'s distance, the pair is wider than the 1 pc tidal limit, so it cannot be bound.', 'retire'),
  'dropped.collocated-primary': outcomeCode('2026-10-29', 'A pair\'s primary promoted as the system anchor\'s companion has neither its own fit nor a measured offset from the anchor, so it has no position.', 'retire'),
  'dropped.no-identifier': outcomeCode('2026-10-29', 'The row has no Gaia source, no HIP of its own and no composable synthetic key.', 'retire', retired('2026-11-12')),
  'dropped.anchor-is-component': outcomeCode('2026-10-29', 'The row\'s ids resolve to its anchor\'s record, which the naming authority already letters as this component, so that record is the component.', 'merge'),
  'dropped.parked-record': outcomeCode('2026-10-29', 'The distance the row states is a parallax a tier above refused, so promoting it would ship the parked record.', 'park', retired('2026-11-12')),
  'dropped.parked-record.gaia-5p': outcomeCode('2026-11-12', 'The distance the row states is a parallax a tier above refused, so promoting it would ship the parked record; the row\'s astrometry route is gaia_5p.', 'park'),
  'dropped.parked-record.other-route': outcomeCode('2026-11-12', 'The distance the row states is a parallax a tier above refused, so promoting it would ship the parked record; the row\'s astrometry route is not gaia_5p.', 'park'),
  'dropped.no-position': outcomeCode('2026-10-29', 'The row has no independent fit, no orbit, and no measured separation and position angle off its anchor.', 'retire'),
  'dropped.no-measured-place': withParams(outcomeCode('2026-12-30', 'The pair\'s primary has no place of its own, only its system\'s lent to it, and the row\'s offset from no placed star of the system is known, so nothing measured says where the row is.', 'retire'), { via: textParam() }),
  'dropped.no-absmag': outcomeCode('2026-10-29', 'The row has no brightness of its own: no photometry, magnitude difference, WDS magnitude or per-component spectral type, and no renderable orbit.', 'retire'),
  'adopted.own-id': outcomeCode('2026-10-29', 'The row\'s own Gaia source or HIP names a record already in the catalogue, which is the component.', 'merge'),
  'adopted.own-hip': outcomeCode('2026-10-29', 'The row\'s Gaia source names no record, but its own HIP names one other than the anchor, which is the component.', 'merge'),
  'adopted.copied-id': withParams(
    outcomeCode('2026-12-29', 'The row was adopted by a held record though every Gaia source and HIP it carries is copied from another star, so the record is that star\'s.', 'merge'),
    { via: textParam(), record: textParam(), recurated: optional(textParam()) },
  ),
  'adopted.sameas-bridge': outcomeCode('2026-10-29', 'A same-as edge bridges the row\'s synthetic key to a Gaia source already in the catalogue, whose record is the component.', 'merge'),
  'adopted.earlier-mint': outcomeCode('2026-10-29', 'An earlier row of this build already minted the record this row names.', 'merge'),
  minted: outcomeCode('2026-10-29', 'The row becomes a new catalogue record.', 'none', retired('2026-11-12')),
  'minted.keyed': outcomeCode('2026-11-12', 'The row becomes a new catalogue record, keyed on a Gaia source or HIP of its own.'),
  'minted.synthetic': outcomeCode('2026-11-12', 'The row becomes a new catalogue record, addressed only by its synthetic key.'),
  repositioned: outcomeCode('2026-10-29', 'An AT-HYG record sitting on the anchor under the anchor\'s name plus this letter is the component, and moves to the row\'s position.', 'merge', retired('2026-11-12')),
  'primary-unresolved': outcomeCode(
    '2026-10-29',
    'A pair\'s primary resolves to no catalogue record and no escape places it, so its pair runs with no anchor.',
    'none', retired('2026-11-01'),
  ),
  'not-applicable': outcomeCode(
    '2026-10-29',
    'Promotion decides nothing for the row: a pair\'s primary that anchors it, or a row in no pair.',
    'none', retired('2026-11-01'),
  ),
  'parked.primary-unresolved': outcomeCode('2026-11-01', 'A pair\'s primary resolves to no catalogue record and no escape places it, so it ships no record of its own and its pair runs with no anchor.', 'park'),
  'parked.unpaired': outcomeCode('2026-11-01', 'The row is in no pair, so promotion has no geometry to place it with and ships no record for it.', 'park'),
  'not-applicable.pair-anchor': outcomeCode('2026-11-01', 'Promotion decides nothing for the row: it is a pair\'s primary that anchors the pair.', 'none', retired('2026-11-17')),
  'pair-anchor.own-star': outcomeCode('2026-11-17', 'The row is a pair\'s primary resolved to the record params.record, which anchors the pair and carries the row\'s own Gaia source, HIP or synthetic key, so it is the row\'s star and a SID keyed on the row\'s identifiers or synthetic key merges into that record\'s.', 'merge'),
  'pair-anchor.other-record': outcomeCode('2026-11-17', 'The row is a pair\'s primary resolved to the record params.record, which anchors the pair but carries none of the row\'s own Gaia source, HIP or synthetic key, so promotion decides nothing for a SID keyed on the row.'),
  ...FACET_CODES,
  ...SIZE_CODES,
  ...HELD_CODES,
  ...MOTION_CODES,
});

type Branch = Parameters<typeof PROMOTION_CODES.code>[0];
type LiveBranch = Parameters<typeof PROMOTION_CODES.liveCode>[0];

const SAMEAS_BRIDGED_ROWS = new Map([
  ['multiples:00047+3416-Da,Db/Db', 'bridged to gaia-dr3:2875176250406193920'],
  ['multiples:01178+4901-Ca,Cb/Cb', 'bridged to gaia-dr3:403123332598347392'],
  ['multiples:12357-1650-Ba,Bb/Bb', 'bridged to gaia-dr3:3523321789291000448'],
  ['multiples:21221+1948-Ba,Bb/Bb', 'bridged to gaia-dr3:1790202571530814464'],
  ['multiples:21334+3058-Ba,Bb/Bb', 'bridged to gaia-dr3:1850540432473446528'],
  ['multiples:22450+6808-Ca,Cb/Cb', 'bridged to gaia-dr3:2224986268437189888'],
]);

/** Still members whose nearest moving member is drawn past the tidal limit. */
export const UNLENT_ROWS = new Map([
  ['gaia-dr3:2518889746625819392', '02007+0456 A: only C moves'],
  ['gaia-dr3:3168098723708657920', '07143+1546 BC: only D moves'],
  ['gaia-dr3:4205774367352917632', '19026-0621 A: only B moves'],
  ['gaia-dr3:1872438585229476608', '20556+3809 A: only B moves'],
  ['multiples:19164+1612-AB/B', 'only C moves'],
  ['multiples:19482+1702-AB/B', 'only C moves'],
  ['multiples:20233+1515-AB/B', 'only D moves'],
  ['multiples:20413+1327-AB/B', 'only C moves'],
]);

export const PROMOTION_INVARIANTS: readonly LineageInvariant[] = [
  lineageInvariant(
    PROMOTION_CODES, 'dropped.anchor-is-component',
    'no multiples.tsv row resolves onto its own anchor\'s record (../identity/README.md#anchor-is-the-component-refusal)',
    NO_EXCEPTIONS,
  ),
  namedExceptionsInvariant(
    PROMOTION_CODES, 'adopted.sameas-bridge',
    'every multiples.tsv row whose star the catalogue holds reaches it on an id of its own, not a same-as bridge, but the rows named (../identity/README.md#same-as-bridge-to-an-already-admitted-source)',
    SAMEAS_BRIDGED_ROWS,
  ),
  lineageInvariant(
    PROMOTION_CODES, 'brightness.anchor-collocated',
    'no minted record takes its anchor\'s magnitude for want of a brightness of its own (../README.md#companion-promotion-from-databinariesmultiplestsv)',
    NO_EXCEPTIONS,
  ),
  namedExceptionsInvariant(
    PROMOTION_CODES, 'motion.unlent.beyond-tidal-limit',
    'no system member ships without a motion while another moves, but the records named (../post-passes/README.md#system-motion)',
    UNLENT_ROWS,
  ),
  lineageInvariant(
    PROMOTION_CODES, 'adopted.copied-id',
    'no companion is taken for a held record through an identifier copied from another star (../identity/README.md#held-by-its-own-id)',
    NO_EXCEPTIONS,
  ),
];

const PROMOTION_EFFECTS = codeEffects([PROMOTION_CODES]);

const MINT_BRANCHES = { keyed: 'minted.keyed', synthetic: 'minted.synthetic' } as const satisfies Record<string, LiveBranch>;

export const PROMOTION_ADMISSION_CODES: ReadonlySet<string> = new Set(
  Object.values(MINT_BRANCHES).map((b) => PROMOTION_CODES.liveCode(b)),
);

type Via = { via: PromotedRow['via'] };

/** Each code's params, declared once beside the codes. */
type ParamsOf<B extends Branch> =
  B extends 'dropped.anchor-is-component' | 'adopted.earlier-mint' | `pair-anchor.${string}` ? Via & { record: string }
  : B extends `adopted.${string}` ? Via & { record: string; recurated?: string }
  : Via;

type FacetParamsOf<F extends Facet> =
  F extends `dust.${string}` ? { av: string }
  : F extends 'brightness.blend-split' ? { n: string }
  : F extends 'brightness.anchor-re-split' ? { record: string }
  : Record<string, never>;

type AbsmagParam = { absmag: string };
type HeldParamsOf<C extends HeldCode> =
  C extends 'existing.recurated.held' ? AbsmagParam & { from_pc: string; to_pc: string; av_from: string; av_to: string }
  : C extends `existing.recurated.${string}` ? AbsmagParam & { av: string; ci_via: CompanionCiVia }
  : C extends 'existing.anchor-dimmed' ? AbsmagParam
  : AbsmagParam & { record: string };

type FacetEntry = readonly [Facet, LineageParams];
type BareFacet = { [F in Facet]: FacetParamsOf<F> extends Record<string, never> ? F : never }[Facet];

const facet = <F extends Facet>(f: F, params: FacetParamsOf<F>): FacetEntry => [f, params];
const flag = (on: boolean, f: BareFacet): FacetEntry | false => on && [f, {}];

export function promotionOriginKey(row: Pick<MultiplesTsvRow, 'systemId' | 'comp'>): string {
  return rowKeyText(MULTIPLES_ROW_KEY, row);
}

export interface PromotionDecision {
  readonly outcome: LineageRow;
  readonly facets: readonly LineageRow[];
}

function adjustmentFacet(a: MintedAdjustment, recordKey: (idx: number) => string): FacetEntry {
  switch (a.pass) {
    case 'blend-split': return facet('brightness.blend-split', { n: String(a.n) });
    case 'anchor-re-split': return facet('brightness.anchor-re-split', { record: recordKey(a.anchorIdx) });
    default: {
      const unmapped: never = a;
      throw new Error(`minted adjustment with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

/** `recordKey` is the origin key of the record at a pre-sort catalogue index. */
export function promotionDecision(r: PromotedRow, recordKey: (idx: number) => string): PromotionDecision {
  const key = promotionOriginKey(r.row);
  const o: RowOutcome = r.outcome;
  const cited = o.kind === 'dropped' && o.reason === 'parked-record' ? o.parked : null;
  const evidence = [r.anchor, r.systemAnchor, cited].filter((k): k is string => k !== null);
  const via = r.via;
  const row = <B extends Exclude<Branch, Facet>>(branch: B, params: ParamsOf<B>): LineageRow => (
    stageRow(PROMOTION_CODES, key, branch, params as LineageParams, evidence)
  );
  const decided = (outcome: LineageRow, facets: readonly (FacetEntry | false)[] = []): PromotionDecision => ({
    outcome,
    facets: facets.flatMap((f) => (f === false ? [] : [stageRow(PROMOTION_CODES, key, f[0], f[1], [])])),
  });
  switch (o.kind) {
    case 'dropped':
      if (o.reason === 'parked-record') {
        return decided(
          row(o.viaGaia5p ? 'dropped.parked-record.gaia-5p' : 'dropped.parked-record.other-route', { via }),
          [flag(o.ownedFit, 'fit.owned')],
        );
      }
      if (o.reason === 'anchor-is-component') {
        return decided(row('dropped.anchor-is-component', { via, record: recordKey(o.idx) }));
      }
      return decided(row(`dropped.${o.reason}`, { via }));
    case 'adopted':
      if (o.via === 'earlier-mint') return decided(row('adopted.earlier-mint', { via, record: recordKey(o.idx) }));
      return decided(
        row(o.via !== 'sameas-bridge' && !carriesOwnId(r.row) ? 'adopted.copied-id' : `adopted.${o.via}`, {
          via, record: recordKey(o.idx), ...(o.recurated === null ? {} : { recurated: o.recurated }),
        }),
        [flag(o.desigConFromAnchor, 'desig-con.from-anchor')],
      );
    case 'minted': {
      const b = o.brightness;
      return decided(row(MINT_BRANCHES[o.synthetic ? 'synthetic' : 'keyed'], { via }), [
        facet(`place.${o.place}`, {}),
        facet(brightnessFacet(b.source), {}),
        ...(b.source === 'no_light' ? [] : [
          b.adjustment !== null && adjustmentFacet(b.adjustment, recordKey),
          flag(b.spectMsFromOwnAbsmag, 'spectral.ms-from-own-absmag'),
          facet(COLOUR_CODES[b.ci], {}),
          facet(dustFacet(b), dustParams(b.av)),
        ]),
        flag(o.constellationSplit, 'constellation.split-from-anchor'),
      ]);
    }
    case 'primary-unresolved':
      return decided(row('parked.primary-unresolved', { via }));
    case 'unpaired':
      return decided(row('parked.unpaired', { via }));
    case 'pair-anchor':
      if (r.anchor === null) throw new Error(`${key}: a pair anchor with no record`);
      return decided(row(o.ownStar ? 'pair-anchor.own-star' : 'pair-anchor.other-record', { via, record: r.anchor }));
    default: {
      const unmapped: never = o;
      throw new Error(`promotion outcome with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

const absmagText = (absmag: number): string => absmag.toFixed(ABSMAG_PARAM_DECIMALS);
const avText = (av: number): string => av.toFixed(AV_PARAM_DECIMALS);

/** A rewritten record's rows, keyed on its own origin key: its last sizing pass with that radius's route params, then each change to a held record's brightness. */
export function rewriteRows(key: string, rewrite: Readonly<RecordRewrite>, recordKey: (idx: number) => string): LineageRow[] {
  const sized = (code: SizeCode, params: RadiusRouteParams): LineageRow => stageRow(PROMOTION_CODES, key, code, params, []);
  const held = <C extends HeldCode>(code: C, params: HeldParamsOf<C>, evidence: readonly string[] = []): LineageRow => (
    stageRow(PROMOTION_CODES, key, code, params as LineageParams, evidence)
  );
  const brightnessRow = (b: HeldRecordBrightness): LineageRow => {
    switch (b.pass) {
      case 'recurated':
        if (b.source === 'held') {
          return held('existing.recurated.held', {
            absmag: absmagText(b.absmag), from_pc: String(b.fromPc), to_pc: String(b.toPc), av_from: avText(b.avFrom), av_to: avText(b.avTo),
          });
        }
        return held(recuratedCode(b.source), { absmag: absmagText(b.absmag), av: avText(b.av), ci_via: b.ci });
      case 'anchor-dimmed':
        return held('existing.anchor-dimmed', { absmag: absmagText(b.absmag) }, sortUtf8([...b.members], (k) => k));
      case 'anchor-re-split':
        return held('existing.anchor-re-split', { absmag: absmagText(b.absmag), record: recordKey(b.anchorIdx) });
      default: {
        const unmapped: never = b;
        throw new Error(`held-record brightness with no row mapping: ${JSON.stringify(unmapped)}`);
      }
    }
  };
  return [sized(`size.${rewrite.sizing.pass}`, radiusRouteParams(rewrite.sizing.radius)), ...rewrite.brightness.map(brightnessRow)];
}

/** The row of a mint shipping its own measured motion; none for one whose motion a later pass replaced. */
export function ownMotionRows(star: Pick<NamedStar, 'originKey' | 'motion'>, { motion, via, evidence }: CitedMotion): LineageRow[] {
  if (star.motion !== motion) return [];
  return [stageRow(PROMOTION_CODES, star.originKey, 'motion.own', { via }, [...new Set(evidence.map(sourceRowRefText))])];
}

export function stillMemberRow(o: StillMemberOutcome): LineageRow {
  const row = (code: Exclude<keyof typeof MOTION_CODES, 'motion.own'>, evidence: readonly string[]): LineageRow => (
    stageRow(PROMOTION_CODES, o.star.originKey, code, {}, evidence)
  );
  switch (o.kind) {
    case 'lent': return row('motion.lent', [o.from.originKey]);
    case 'none-moves': return row('motion.unlent.none-moves', []);
    case 'beyond-tidal-limit': return row('motion.unlent.beyond-tidal-limit', [o.nearest.originKey]);
    default: {
      const unmapped: never = o;
      throw new Error(`still member with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

export function decisionRows(d: PromotionDecision): LineageRow[] {
  return [d.outcome, ...d.facets];
}

/** Promotion's lines folded per live code. */
export type PromotionCounts = StageCounts<typeof PROMOTION_CODES>;

export const familyTotal = (counts: PromotionCounts, family: string): number => {
  const prefix = `${PROMOTION_CODES.stage}.${family}.`;
  return PROMOTION_CODES.live.reduce((n, code) => (code.startsWith(prefix) ? n + counts[code] : n), 0);
};

function recuratedPartition(counts: PromotionCounts): Record<RecuratedBrightness, number> {
  const c = (code: HeldCode): number => counts[PROMOTION_CODES.liveCode(code)];
  return {
    dmag_imputed: c(recuratedCode('dmag_imputed')), wds_mag: c(recuratedCode('wds_mag')),
    spectral: c(recuratedCode('spectral')), held: c('existing.recurated.held'),
  };
}

export function promotionSummary(counts: PromotionCounts, derived: PromotionStats, pairRows: number): string {
  const c = (branch: LiveBranch): number => counts[PROMOTION_CODES.liveCode(branch)];
  return `  scanned ${pairRows} pair rows; promoted ${familyTotal(counts, 'minted')} `
    + `(${c('minted.synthetic')} via synthetic ID); `
    + `already-in-catalog ${familyTotal(counts, 'adopted')} `
    + `(re-curated ${formatPartition(recuratedPartition(counts))}, `
    + `${c('adopted.sameas-bridge')} via same-as bridge); `
    + `dropped (no-position=${c('dropped.no-position')}, no-measured-place=${c('dropped.no-measured-place')}, `
    + `beyond-tidal=${c('dropped.beyond-tidal-limit')}, `
    + `no-absmag=${c('dropped.no-absmag')}, compound-comp=${c('dropped.compound-comp')}, `
    + `collocated-primary=${c('dropped.collocated-primary')}, anchor-is-component=${c('dropped.anchor-is-component')}); `
    + `absmag spectral-derived=${c('brightness.spectral')}, spect ms-from-own-absmag=${c('spectral.ms-from-own-absmag')}, `
    + `wds-mag-derived=${c('brightness.wds-mag')}, no-light=${c('brightness.unlit')}, `
    + `blend-split=${c('brightness.blend-split')}, `
    + `dimmed-anchors=${c('existing.anchor-dimmed')} (skipped ${derived.companionBlendDimSkipped}, `
    + `unfit ${derived.companionBlendDimUnfit}, outside ${derived.companionBlendDimOutside}, `
    + `gaia-resolved ${derived.companionBlendDimGaiaResolved}, `
    + `beyond-separation ${derived.companionBlendDimBeyondSeparation}, misfit ${derived.companionBlendDimMisfit}), `
    + `own motion=${c('motion.own')}, lent motion=${c('motion.lent')} (none to lend ${familyTotal(counts, 'motion.unlent')}), `
    + `constellation-split-from-anchor=${c('constellation.split-from-anchor')}, `
    + `refused-parked=${familyTotal(counts, 'dropped.parked-record')} `
    + `(via gaia_5p ${c('dropped.parked-record.gaia-5p')}, owned fit ${c('fit.owned')})`;
}

export interface PromotionLineage {
  readonly lineage: LineageRow[];
  readonly identity: IdentityRow[];
  readonly mintSynth: ReadonlyMap<string, string>;
}

/** Each row's lineage row; and one identity row per record promotion mints, carrying its row's synthetic key even when keyed on its own id, and one per row it removes or merges (a retire, park or merge outcome) keyed on the HIP and Gaia cells it arrived with and the synthetic key a mint from it would carry, less any designation `founded` (membership's records) or a mint of this stage already carries. */
export function promotionLineage(
  rows: readonly PromotedRow[], stars: Unsorted, founded: ReadonlySet<string>,
  rewrites: ReadonlyMap<NamedStar, Readonly<RecordRewrite>>, motions: SystemMotions,
): PromotionLineage {
  const recordKey = (idx: number): string => stars[idx].originKey;
  const decided = rows.map((r) => promotionDecision(r, recordKey));
  const lineage = [
    ...decided.flatMap(decisionRows),
    ...[...rewrites].flatMap(([star, rewrite]) => rewriteRows(star.originKey, rewrite, recordKey)),
    ...[...motions.own].flatMap(([star, cited]) => ownMotionRows(star, cited)),
    ...motions.still.map(stillMemberRow),
  ];
  const synth = mintSynthDesignations(rows, stars);
  const minted = rows.flatMap(({ outcome: o }) => (o.kind === 'minted' ? [stars[o.idx]] : []))
    .map((s) => promotionIdentityRow(s.originKey, s.hip, s.gaiaSourceId, withDesignation(starDesignations({ ...s, isSol: false }), synth.get(s.originKey))));
  const claimed = new Set([...founded, ...minted.flatMap((m) => m.designations)]);
  const removed = rows.flatMap((r, i): IdentityRow[] => {
    const effect = PROMOTION_EFFECTS.get(decided[i].outcome.code);
    if (effect === undefined || effect === 'none') return [];
    const designations = starDesignations({
      isSol: false, hip: r.row.hip, hd: null, hdAlt: [], hr: null, hrAlt: [], gl: null, syntheticId: r.synthKey,
      gaiaSourceId: r.row.gaiaSourceId,
    }).filter((d) => !claimed.has(d));
    if (designations.length === 0) return [];
    const kept = <T>(value: T | null, ns: string): T | null => (
      value !== null && designations.includes(`${ns}:${value}`) ? value : null
    );
    return [promotionIdentityRow(
      promotionOriginKey(r.row), kept(r.row.hip, 'hip'), kept(r.row.gaiaSourceId, 'gaia_dr3'), designations,
    )];
  });
  return { lineage, identity: [...minted, ...removed], mintSynth: synth };
}

/** Each minted record's row's `synth:` designation, by the record's origin key: a keyed mint carries it too, the synth↔component same-as edge (/docs/sid.md#41-same-as-equivalence-graph), so a SID keyed on it continues on the record. */
export function mintSynthDesignations(rows: readonly PromotedRow[], stars: Unsorted): ReadonlyMap<string, string> {
  return new Map(rows.flatMap(({ outcome: o, synthKey }) => (
    o.kind === 'minted' ? [[stars[o.idx].originKey, synthDesignation(synthKey)] as const] : []
  )));
}

/** `designations` with `extra` appended unless absent or already there. */
export function withDesignation(designations: string[], extra: string | undefined): string[] {
  return extra === undefined || designations.includes(extra) ? designations : [...designations, extra];
}

function promotionIdentityRow(
  key: string, hip: number | null, gaiaSourceId: string | null, designations: readonly string[],
): IdentityRow {
  return identityRow(key, recordKeyCells({ tyc: null, hip, hd: null, gl: null, gaiaSourceId }), designations);
}
