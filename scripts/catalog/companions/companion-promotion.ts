// Promotes the secondaries of multiples.tsv's physical pairs that no manifest record holds.
// See ./README.md#companion-promotion-from-databinariesmultiplestsv.

import {
  FLAG_BINARY_COMPANION_ONLY,
  FLAG_BINARY_COMPANION_SYNTHETIC,
  FLAG_NO_LIGHT,
  recordHasLight,
} from '../../../src/catalog-format/record/catalog-pure';
import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import {
  SPECTRAL_UNKNOWN,
  type SpectralInfo,
  classifyFromSimbad,
  resolveSpectDisplay,
} from '../../../src/catalog-format/spectral/spectral-classify';
import {
  absmagFromSpectral,
  physicalRadius,
  spectralClassCi,
  spectralClassColorIsDerivable,
  spectralFromAbsmag,
  type RadiusResolution,
} from '../../../src/catalog-format/spectral/physical-radius';
import { avSolToStar, type DustGrid } from '../distance/dust/dust-deextinction-pure';
import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import { carriesOthersIdsAlone, nameOneStar } from '../../binaries/identifier-stars/identifier-stars-pure';
import type { PhotometryVia, SpectVia } from '../../binaries/multiples-record-pure';
import { canonicalCompLetter, parentComponentToken, rowSyntheticId, wdsRootOf } from '../../binaries/component-tokens-pure';
import { hasRenderableOrbit } from '../../../src/catalog-format/binaries/binaries-format';
import { fold } from '../../util/counts/tally-pure';
import { promotionOriginKey } from './promotion-lineage/promotion-lineage-pure';
import { companionAbsmagIsObserved, companionCiIsObservedVia } from './companion-dust-pure';
import type { ConstellationAssignment } from '../parse/constellations/constellations';
import type { NamedStar } from '../parse/stars-parse';
import { inheritedDesignationCon, NO_DESIGNATION_CON } from '../classic-ids/designation-constellation/designation-constellation-pure';
import type { CalibratedGaiaRow } from '../distance/gaia-calibration/calibrated-row-pure';
import type { CitedMotion, OwnMotion } from '../distance/space-motion';
import { NO_MOTION } from '../distance/velocity';
import { isAnchorGrade } from '../multiplicity/anchor-grade-pure';
import { heldPhotometry } from '../multiplicity/held-photometry-pure';
import { rebasedAnchorOffset } from './placement/anchor-offset-pure';
import type { MultiplesTsvRow } from './multiples-row';
import {
  adjustMinted, type CompanionAbsmagSource, type HeldVia, type CompanionCiVia, type HeldRecordBrightness, type LitAbsmag, type NoLightBrightness,
  type LitBrightness,
  type PromotedRow, type PromotionStats, type RecordRewrite, type RecuratedBrightness, type RowOutcome, type SizingPass, type SystemMotions,
} from './promotion-outcome';
import {
  isInAnchorsGroup,
  measuredPlace, resolveEscapePosition, resolvePosition, type CompanionPlacement, type Unplaced,
} from './placement/placement';
import { SystemIndex, type PairCursor, type SystemAnchor } from './identity/system-index';
import { copiesAnchor, isRowStar, MintedIds, resolveRowIdentity } from './identity/row-identity';
import type { RefusalIndex } from './identity/refusal-index';
import type { DeferredIdentity, RowDesignations } from '../parse/stars-parse';
import { recordSpectralInfo, starDistPc } from './post-passes/held-record';
import { splitBlends, type BlendSplitCandidate } from './post-passes/blend-split';
import { SystemicGroups } from './post-passes/systemic-velocity';
import { systemRows } from './post-passes/system-members-pure';
import { lendSystemMotion, type SystemMember } from './post-passes/system-motion';
import { ComponentSlots, parentRecordIdx, reHomeInnerPairs, type ReHomed } from './post-passes/inner-rehome';
import {
  ANCHOR_DIM_VERDICTS, anchorMagIsCatalogued, componentDepth, dimAnchors, type AnchorDimCandidate, type AnchorDimVerdict,
} from './post-passes/anchor-dim';
import type { Records } from '../record/record-phase';


export const PHOTOMETRY_VIA_SYSTEM_INHERITED = 'system_inherited' satisfies PhotometryVia;
export const PHOTOMETRY_VIA_GAIA = 'gaia_riello' satisfies PhotometryVia;

/** The spect_via values whose type describes this component alone, not its
 *  system: README.md#promoted-companion-field-inheritance. */
export const PER_COMPONENT_SPECT_VIA: ReadonlySet<string> = new Set([
  'curated', 'simbad', 'simbad_source', 'gspspec',
] satisfies SpectVia[]);

/** Of those, the ones an absolute magnitude may be read off: an ESP-ELS letter
 *  does not say dwarf or giant. */
const BRIGHTNESS_SPECT_VIA: ReadonlySet<string> = new Set([
  'curated', 'simbad', 'simbad_source',
] satisfies SpectVia[]);

/** True when the row's `ci` is its OWN observed B−V (dust-reddened), so
 *  build-time de-extinction must de-redden it. False when the row's ci is
 *  inherited from the system primary (Sirius B's row carrying Sirius A's
 *  0.009 white) or absent, and companionCi derives an intrinsic B−V from spectral type or the solar fallback —
 *  those are already extinction-free and must not be de-reddened. */
export function companionCiIsObserved(secondary: MultiplesTsvRow): boolean {
  return secondary.ci !== null
    && secondary.photometryVia !== PHOTOMETRY_VIA_SYSTEM_INHERITED;
}

export interface CompanionCi {
  value: number;
  via: CompanionCiVia;
}

/** The B−V a companion ships, de-reddened by `av` only where it is observed. */
export function companionCi(
  secondary: MultiplesTsvRow,
  spectralInfo: SpectralInfo,
  av: number,
): CompanionCi {
  const via: CompanionCiVia = companionCiIsObserved(secondary) ? 'own'
    : spectralClassColorIsDerivable(spectralInfo) ? 'spectral_derived' : 'none';
  const value = via === 'own' ? secondary.ci as number : spectralClassCi(spectralInfo);
  return { value: companionCiIsObservedVia(via) ? value - av / R_V : value, via };
}


export type CompanionAbsmag = LitAbsmag | NoLightBrightness;

/** Absmag sources that measure THIS component's own light — the gate for
 *  the MS-from-own-absmag spectral re-derivation. `anchor_collocated`
 *  reproduces the anchor's brightness, so deriving a type from it would
 *  just re-mint the primary; `spectral` is itself type-derived and would be
 *  circular. */
function isOwnBrightnessSource(source: CompanionAbsmagSource): source is 'dmag_imputed' | 'own' | 'wds_mag' {
  return source === 'dmag_imputed' || source === 'own' || source === 'wds_mag';
}

function rowOwnWdsMag(row: MultiplesTsvRow): number | null {
  return row.orbitRole === 'primary' ? row.magPri : row.magSec;
}

/** The record the pair's orbit is drawn around (`PromoteRowContext.orbitPrimary`); without one no orbit of the pair can be addressed. */
export type AnchorRecord = 'lit' | 'no_light' | 'absent';

export interface ImputeContext {
  /** False for a pair-row-primary escape: that row's Δmag spans the SUB-pair
   *  it heads, not the anchor→row separation. */
  readonly anchorDmagApplies: boolean;
  /** True when the escape row's only ids were inherited, so its "own"
   *  photometry was reached through the anchor's identifier and IS the
   *  anchor's blend. */
  readonly ownPhotometryIsAnchorBlend: boolean;
  readonly anchor: AnchorRecord;
}

export const SECONDARY_ROW: ImputeContext = {
  anchorDmagApplies: true, ownPhotometryIsAnchorBlend: false, anchor: 'lit',
};

// Null means no honest brightness source, and the caller drops the row —
// except where the pair has a primary record and a renderable orbit
// binaries.bin must keep addressing: that mints a no-light record (README.md#no-light-companions).
export function imputeCompanionAbsmag(
  secondary: MultiplesTsvRow,
  primary: MultiplesTsvRow | null,
  spectral: SpectralInfo,
  { anchorDmagApplies, ownPhotometryIsAnchorBlend, anchor }: ImputeContext = SECONDARY_ROW,
): CompanionAbsmag | null {
  const primaryAbsmag = anchor === 'no_light' || primary === null || carriesOthersIdsAlone(primary) ? null : primary.absmag;
  const dmag = secondary.dmag;
  const inheritedPhotometry =
    secondary.photometryVia === PHOTOMETRY_VIA_SYSTEM_INHERITED;

  if (anchorDmagApplies && inheritedPhotometry
      && primaryAbsmag !== null && dmag !== null) {
    return { absmag: primaryAbsmag + dmag, source: 'dmag_imputed' };
  }
  if (!inheritedPhotometry && !ownPhotometryIsAnchorBlend
      && secondary.absmag !== null) {
    return { absmag: secondary.absmag, source: 'own' };
  }
  if (anchorDmagApplies && primaryAbsmag !== null && dmag !== null) {
    return { absmag: primaryAbsmag + dmag, source: 'dmag_imputed' };
  }
  const ownWdsMag = rowOwnWdsMag(secondary);
  const distPc = secondary.distPc ?? primary?.distPc ?? null;
  if (ownWdsMag !== null && distPc !== null && distPc > 0) {
    return {
      absmag: absoluteMagnitude(ownWdsMag, distPc),
      source: 'wds_mag',
    };
  }
  if (BRIGHTNESS_SPECT_VIA.has(secondary.spectVia)) {
    const mv = absmagFromSpectral(spectral);
    if (mv !== null) return { absmag: mv, source: 'spectral' };
  }
  if (anchor !== 'absent' && hasRenderableOrbit(secondary)) return { source: 'no_light' };
  if (!anchorDmagApplies && primaryAbsmag !== null) {
    return { absmag: primaryAbsmag, source: 'anchor_collocated' };
  }
  return null;
}

/** The observed-frame geometry a dim candidate is judged on: which WDS magnitude
 *  is the member's own and which the anchor's, how deep the letter that anchor
 *  magnitude describes sits, and the pair's separation. A pair-row-primary
 *  escape heads its own sub-pair, so its `mag_pri` IS the member's light and its
 *  offset from the anchor is the Stage-6 root composition rather than the row's
 *  own sep. */
function anchorDimGeometry(row: MultiplesTsvRow, anchorRow: MultiplesTsvRow): {
  memberWdsMag: number | null;
  anchorWdsMag: number | null;
  anchorDepth: number;
  sepArcsec: number | null;
} {
  const isPairRowPrimary = row.orbitRole === 'primary';
  return {
    memberWdsMag: isPairRowPrimary ? row.magPri : row.magSec,
    anchorWdsMag: isPairRowPrimary ? null : row.magPri,
    anchorDepth: componentDepth(anchorRow.comp),
    sepArcsec: isPairRowPrimary
      ? rebasedAnchorOffset(row, anchorRow)?.sepArcsec ?? null
      : row.sepArcsec,
  };
}

interface ResolvedSpectral {
  info: SpectralInfo;
  display: string | null;
}

function resolveCompanionSpectral(row: MultiplesTsvRow): ResolvedSpectral {
  const raw = row.spect.trim();
  if (raw) {
    const parsed = classifyFromSimbad(raw);
    if (parsed) {
      const display = resolveSpectDisplay(raw, raw);
      return { info: parsed, display };
    }
  }
  return { info: SPECTRAL_UNKNOWN, display: null };
}

/** Not display names — the ladder composes those from structure
 *  (`../naming/README.md`). These probe AT-HYG's OWN convention, the
 *  anchor's name with the component letter appended, and the index they hit
 *  holds the manifest's `proper` cells alone, so a base composed off a
 *  Bayer or catalogue designation could never match one. */
function athygDoubleProbeNames(
  ctx: PromoteRowContext,
  anchorStar: NamedStar | null,
): string[] {
  const { systemAnchorStar, canonicalComp } = ctx;
  if (!canonicalComp) return [];
  const bases = [anchorStar?.printedName ?? '', systemAnchorStar?.printedName ?? ''].map((b) => b.trim()).filter((b) => b !== '');
  return [...new Set(bases.map((base) => `${base} ${canonicalComp}`))];
}

/** No record is the primary's own, or the one its own identifier names is where its root's anchor, another star, stands. */
function standsOnAnother(primary: MultiplesTsvRow, ownIdx: number | null, root: SystemAnchor | undefined): boolean {
  return ownIdx === null || (ownIdx === root?.catalogIdx && !nameOneStar(primary.comp, root.primaryRow.comp));
}

/** One entry holds the pair and names its companion: the primary stands on that record, and the companion mints. */
function copiesOwnCompanion(primary: MultiplesTsvRow, secondaries: readonly MultiplesTsvRow[]): boolean {
  return [primary.stars.gaia, primary.stars.hip].some((s) => s?.claim === 'copied' && secondaries.some((r) => r.comp === s.owner));
}

interface PromoteRowContext {
  row: MultiplesTsvRow;
  /** The SAME row the caller resolved `position` against, or `promotion.fit.owned` answers about a different pairing. */
  anchorPrimaryRow: MultiplesTsvRow;
  /** Catalog NamedStar of the local anchor primary; null when it never made it
   *  into the catalog. */
  anchorStar: NamedStar | null;
  /** `anchorStar`, else the primary's parent component, which the runtime re-homes the pair onto. */
  orbitPrimary: NamedStar | null;
  /** Catalog NamedStar of the WDS-root system primary — the inheritance source
   *  when the local anchor is unresolved (δ Vel CD's local primary C never
   *  promotes). */
  systemAnchorStar: NamedStar | null;
  anchorCatalogIdx: number | null;
  /** The caller's `resolvePosition` or `resolveEscapePosition`; a row neither adopted nor placed drops with the reason. */
  position: CompanionPlacement | Unplaced;
  /** Canonical comp letter for the row — the composer's component letter post-sort. */
  canonicalComp: string;
  /** `rowSyntheticId` of the row, over `canonicalComp`: the key a mint
   *  carries, and the one its PromotedRow records. */
  synthKey: string;
  /** True when this row is a pair-row-primary escape (the cursor primary
   *  itself, promoted as a companion of the WDS-root anchor); drives
   *  anchorDmagApplies=false in imputeCompanionAbsmag. */
  isPairRowPrimary: boolean;
}

/** The record a companion takes its system's properties from: README.md#promoted-companion-field-inheritance. */
function inheritedFrom(ctx: PromoteRowContext): NamedStar | null {
  return ctx.orbitPrimary ?? ctx.systemAnchorStar;
}

type DimCandidate = AnchorDimCandidate & {
  /** Null for a member already in the catalogue. */
  minted: LitBrightness | null;
};

type SplitCandidate = BlendSplitCandidate & { brightness: LitBrightness };

interface PromotionState {
  index: SystemIndex;
  refusals: RefusalIndex;
  existingStars: readonly NamedStar[];
  existingStarsLength: number;
  newStars: NamedStar[];
  readonly conAssignment: ConstellationAssignment;
  readonly dustGrid: DustGrid;
  minted: MintedIds;
  /** Records whose absmag came from a component's own Gaia photometry
   *  (`gaia_riello`), keyed by the BACKING source_id (`row.gaiaSourceId`
   *  before any inherited-id strip). A source backing ≥2 of these is an
   *  unresolved blend whose combined light the post-pass splits. */
  gaiaPhotometryByBackingSource: Map<string, SplitCandidate[]>;
  /** See post-passes/README.md#anchor-flux-conservation. */
  anchorDimCandidates: DimCandidate[];
  /** Each lit mint, and whether it is registered with the anchor whose entry holds its light. */
  litMints: Map<NamedStar, { readonly photometry: LitMintPhotometry; inItsDonor: boolean }>;
  /** `<anchorIdx> <memberIdx>` pairs already registered off an existing catalog
   *  record, so a member reached from two cursors subtracts its flux once. */
  existingDimMembers: Set<string>;
  gaiaAstrometry: Map<string, CalibratedGaiaRow>;
  ownMotion: OwnMotion;
  synthGaiaBridges: Map<string, string>;
  deferred: ReadonlyMap<string, DeferredIdentity>;
  /** The Gaia source each deferred row's HIP is on: that record alone ships the HIP. */
  deferredHipSources: ReadonlyMap<number, string>;
  /** Members already re-curated this run and where their brightness came
   *  from, so a member reached from two cursors is repositioned once and
   *  every registration of it reads the same source. */
  recuratedMembers: Map<number, RecuratedBrightness>;
  rewrites: Map<NamedStar, RecordRewrite>;
  /** What each mint on its own motion read it from. */
  ownMotions: Map<NamedStar, CitedMotion>;
}

function recordRewrite(
  state: PromotionState, star: NamedStar, pass: SizingPass, radius: RadiusResolution, brightness?: HeldRecordBrightness,
): void {
  const held = state.rewrites.get(star);
  if (held === undefined) {
    state.rewrites.set(star, { sizing: { pass, radius }, brightness: brightness === undefined ? [] : [brightness] });
    return;
  }
  held.sizing = { pass, radius };
  if (brightness !== undefined) held.brightness.push(brightness);
}

/** post-passes/README.md#registration. */
function registerExistingMemberForAnchorDim(
  ctx: PromoteRowContext,
  state: PromotionState,
  memberIdx: number,
  recurated: RecuratedBrightness | null,
): void {
  const { row, anchorPrimaryRow, anchorStar, anchorCatalogIdx } = ctx;
  if (recurated === 'spectral') return;
  if (anchorCatalogIdx === null || anchorStar === null
      || memberIdx === anchorCatalogIdx
      || !anchorMagIsCatalogued(anchorStar)) {
    return;
  }
  const pairKey = `${anchorCatalogIdx} ${memberIdx}`;
  if (state.existingDimMembers.has(pairKey)) return;
  state.existingDimMembers.add(pairKey);
  const member = state.existingStars[memberIdx];
  state.anchorDimCandidates.push({
    anchorIdx: anchorCatalogIdx,
    member,
    memberSpectral: recordSpectralInfo(member),
    source: recurated === null || recurated === 'held' ? 'own' : recurated,
    dmag: row.dmag,
    // post-passes/README.md#the-separation-gate: never structural.
    structural: false,
    ...anchorDimGeometry(row, anchorPrimaryRow),
    av: avSolToStar(state.dustGrid, member.x, member.y, member.z),
    minted: null,
  });
}

function anchorRecord(star: NamedStar | null): AnchorRecord {
  if (star === null) return 'absent';
  return isNoLight(star) ? 'no_light' : 'lit';
}

function isNoLight(star: NamedStar | null): boolean {
  return star !== null && !recordHasLight(star.flags);
}

function deExtinctCompanionAbsmag(imputed: LitAbsmag, av: number): number {
  return companionAbsmagIsObserved(imputed.source) ? imputed.absmag - av : imputed.absmag;
}

/** The two tiers that place a record ON its own Gaia 5p solution. */
const DIST_VIA_OWN_GAIA_FIT: ReadonlySet<string> = new Set([
  'bailer_jones', 'gaia_dr3_inversion',
]);

/** See README.md#re-curation-of-an-already-in-catalog-member. */
function ownFitFailsAnchorGrade(
  star: NamedStar, gaiaAstrometry: Map<string, CalibratedGaiaRow>,
): boolean {
  if (star.gaiaSourceId === null) return false;
  if (star.distVia === null || !DIST_VIA_OWN_GAIA_FIT.has(star.distVia)) {
    return false;
  }
  const g = gaiaAstrometry.get(star.gaiaSourceId);
  return g !== undefined && !isAnchorGrade(g);
}

function isCuratedRecuration(
  imputed: CompanionAbsmag,
): imputed is LitAbsmag & { source: Exclude<RecuratedBrightness, 'held'> } {
  return imputed.source === 'dmag_imputed' || imputed.source === 'wds_mag'
    || imputed.source === 'spectral';
}

/** Applied in place, so this adds no star and retires none.
 *  See README.md#re-curation-of-an-already-in-catalog-member. */
function recurateExistingMember(
  ctx: PromoteRowContext,
  state: PromotionState,
  memberIdx: number,
): RecuratedBrightness | null {
  const prior = state.recuratedMembers.get(memberIdx);
  if (prior !== undefined) return prior;
  const { row, anchorPrimaryRow, position, isPairRowPrimary } = ctx;
  if (isPairRowPrimary || typeof position === 'string' || position.witness === 'own-fit') return null;
  const member = state.existingStars[memberIdx];
  if (!ownFitFailsAnchorGrade(member, state.gaiaAstrometry)) return null;

  const avAt = (s: { x: number; y: number; z: number }): number =>
    avSolToStar(state.dustGrid, s.x, s.y, s.z);
  const dOld = starDistPc(member);
  const avOld = avAt(member);
  const dNew = starDistPc(position);
  const avNew = avAt(position);

  member.x = position.x;
  member.y = position.y;
  member.z = position.z;
  member.conIndex = state.conAssignment.indexAt(position.x, position.y, position.z);
  const inheritAnchor = inheritedFrom(ctx);
  if (inheritAnchor?.motion.kind === 'measured') member.motion = inheritAnchor.motion;
  member.distVia = inheritAnchor?.distVia ?? null;
  const spectral = recordSpectralInfo(member);
  const imputed = imputeCompanionAbsmag(row, anchorPrimaryRow, spectral, {
    ...SECONDARY_ROW, anchor: anchorRecord(ctx.orbitPrimary),
  });
  let change: HeldRecordBrightness;
  if (imputed !== null && isCuratedRecuration(imputed)) {
    const source = imputed.source;
    const wdsMag = rowOwnWdsMag(row);
    const absmag = source === 'wds_mag' && wdsMag !== null
      ? absoluteMagnitude(wdsMag, dNew) : imputed.absmag;
    member.absmag = deExtinctCompanionAbsmag({ absmag, source }, avNew);
    const ci = companionCi(row, spectral, avNew);
    member.ci = ci.value;
    member.ciObserved = companionCiIsObservedVia(ci.via);
    change = { pass: 'recurated', source, absmag: member.absmag, av: avNew, ci: ci.via };
  } else {
    if (dOld > 0 && dNew > 0) {
      const held = heldPhotometry(member, { pc: dOld, av: avOld }, { pc: dNew, av: avNew });
      member.absmag = held.absmag;
      member.ci = held.ci;
    }
    change = {
      pass: 'recurated', source: 'held', absmag: member.absmag, fromPc: dOld, toPc: dNew, avFrom: avOld, avTo: avNew,
    };
  }
  const radius = physicalRadius(member.absmag, spectral);
  member.physicalRadius = radius.rSun;
  recordRewrite(state, member, 'recurated', radius, change);
  state.recuratedMembers.set(memberIdx, change.source);
  return change.source;
}

/** Every route by which a pair row resolves to a record the catalogue
 *  already holds ends here, so each gets the same treatment. */
function adoptExistingMember(
  ctx: PromoteRowContext,
  state: PromotionState,
  memberIdx: number,
  via: HeldVia,
): RowOutcome {
  const desigConFromAnchor = inheritAnchorDesignationCon(
    state.existingStars[memberIdx], inheritedFrom(ctx),
  );
  const recurated = recurateExistingMember(ctx, state, memberIdx);
  registerExistingMemberForAnchorDim(ctx, state, memberIdx, recurated);
  return { kind: 'adopted', idx: memberIdx, via, desigConFromAnchor, recurated };
}

/** A record a pair row resolves to displays a name composed off the anchor
 *  ("Fomalhaut C"), so it is named for the ANCHOR's designation whatever its
 *  own position says — the same rule the mint path applies. It reaches
 *  existing records only since the primaries began admitting components in
 *  their own right: Fomalhaut C arrives as CNS5's GJ 13282, sits in Aquarius,
 *  and is α PsA C. Only fills an empty value, so a record IV/27A or the naming
 *  ladder already answered for keeps its own. */
function inheritAnchorDesignationCon(
  member: NamedStar,
  anchor: NamedStar | null,
): boolean {
  if (anchor === null || member.desigCon.via !== 'none') return false;
  member.desigCon = inheritedDesignationCon(anchor.desigCon);
  return member.desigCon.via !== 'none';
}

interface PhotometricFields {
  absmag: number;
  ci: number;
  physicalRadius: number;
  spectral: ResolvedSpectral;
}

type MintPhotometry =
  | PhotometricFields & { kind: 'lit'; radius: RadiusResolution; brightness: LitBrightness; av: number }
  | PhotometricFields & { kind: 'no-light'; brightness: NoLightBrightness };

type LitMintPhotometry = Extract<MintPhotometry, { kind: 'lit' }>;

const NO_LIGHT_PHOTOMETRY: MintPhotometry = {
  kind: 'no-light', absmag: Number.NaN, ci: Number.NaN, physicalRadius: Number.NaN,
  spectral: { info: SPECTRAL_UNKNOWN, display: null }, brightness: { source: 'no_light' },
};

function litPhotometry(
  row: MultiplesTsvRow,
  imputed: LitAbsmag,
  rowSpectral: ResolvedSpectral,
  av: number,
): Extract<MintPhotometry, { kind: 'lit' }> {
  // Runs before the MS re-derivation below, whose MV_MS_TABLE calibration
  // is intrinsic M_V.
  const absmag = deExtinctCompanionAbsmag(imputed, av);
  const spectMsFromOwnAbsmag = !PER_COMPONENT_SPECT_VIA.has(row.spectVia)
    && isOwnBrightnessSource(imputed.source);
  const spectral = spectMsFromOwnAbsmag ? { info: spectralFromAbsmag(absmag), display: null } : rowSpectral;
  const ci = companionCi(row, spectral.info, av);
  const radius = physicalRadius(absmag, spectral.info);
  return {
    kind: 'lit', absmag, ci: ci.value, physicalRadius: radius.rSun, spectral, radius, av,
    brightness: { source: imputed.source, spectMsFromOwnAbsmag, ci: ci.via, av, adjustment: null },
  };
}

/** Whether the anchor could hold the mint's light, and so was registered: post-passes/README.md#anchor-flux-conservation. */
function registerMintForAnchorDim(
  ctx: PromoteRowContext,
  state: PromotionState,
  minted: NamedStar,
  { brightness, spectral, av }: LitMintPhotometry,
  structural: boolean,
): boolean {
  const { row, anchorPrimaryRow, anchorStar, anchorCatalogIdx } = ctx;
  const { source } = brightness;
  if (!isOwnBrightnessSource(source) || anchorCatalogIdx === null || anchorStar === null || !anchorMagIsCatalogued(anchorStar)) return false;
  state.anchorDimCandidates.push({
    anchorIdx: anchorCatalogIdx,
    member: minted,
    memberSpectral: spectral.info,
    source,
    dmag: row.dmag,
    structural,
    ...anchorDimGeometry(row, anchorPrimaryRow),
    av,
    minted: brightness,
  });
  return true;
}

/** A mint an earlier row placed off another anchor, whose light this row's copied identifier puts inside its own: post-passes/README.md#registration. */
function registerEarlierMintInItsDonor(ctx: PromoteRowContext, state: PromotionState, memberIdx: number): void {
  if (ctx.isPairRowPrimary || memberIdx === ctx.anchorCatalogIdx || !copiesAnchor(ctx.row, ctx.anchorPrimaryRow)) return;
  const minted = state.newStars[memberIdx - state.existingStarsLength];
  const mint = state.litMints.get(minted);
  if (mint === undefined || mint.inItsDonor) return;
  mint.inItsDonor = registerMintForAnchorDim(ctx, state, minted, mint.photometry, true);
}

/** A lit mint's size row and its post-pass candidacies. */
function registerLitMint(
  ctx: PromoteRowContext,
  state: PromotionState,
  minted: NamedStar,
  photometry: LitMintPhotometry,
  idsInheritedFromAnchor: boolean,
): void {
  const { row } = ctx;
  const { brightness, spectral } = photometry;
  recordRewrite(state, minted, 'mint', photometry.radius);
  const registered = registerMintForAnchorDim(ctx, state, minted, photometry, idsInheritedFromAnchor);
  state.litMints.set(minted, { photometry, inItsDonor: registered && idsInheritedFromAnchor });
  // post-passes/README.md#blend-split: keyed on the source before the strip.
  if (brightness.source === 'own' && row.photometryVia === PHOTOMETRY_VIA_GAIA
      && row.gaiaSourceId !== null) {
    const bucket = state.gaiaPhotometryByBackingSource.get(row.gaiaSourceId);
    const cand: SplitCandidate = { star: minted, spectral: spectral.info, brightness };
    if (bucket) bucket.push(cand);
    else state.gaiaPhotometryByBackingSource.set(row.gaiaSourceId, [cand]);
  }
}

/** Shared by the secondary loop and the pair-row-primary escape; only the
 *  position and anchor sources differ between them. */
function promoteRow(
  ctx: PromoteRowContext,
  state: PromotionState,
): RowOutcome {
  const { row, anchorPrimaryRow, anchorStar, anchorCatalogIdx,
          position, canonicalComp, isPairRowPrimary, synthKey: synthId } = ctx;
  const identity = resolveRowIdentity(
    row, { primaryRow: anchorPrimaryRow, star: anchorStar, catalogIdx: anchorCatalogIdx }, canonicalComp, synthId, state,
  );
  if (identity.kind === 'decided') {
    if (identity.outcome.kind === 'adopted') registerEarlierMintInItsDonor(ctx, state, identity.outcome.idx);
    return identity.outcome;
  }
  if (identity.kind === 'held') return adoptExistingMember(ctx, state, identity.idx, identity.via);
  const { gaia: companionGaia, hip: companionHip, synthetic: usesSynth, idsInheritedFromAnchor } = identity;
  if (typeof position === 'string') return { kind: 'dropped', reason: position };
  const rowSpectral = resolveCompanionSpectral(row);
  const imputed = imputeCompanionAbsmag(row, anchorPrimaryRow, rowSpectral.info, {
    anchorDmagApplies: !isPairRowPrimary,
    ownPhotometryIsAnchorBlend: isPairRowPrimary && idsInheritedFromAnchor,
    anchor: anchorRecord(ctx.orbitPrimary),
  });
  if (imputed === null) {
    return { kind: 'dropped', reason: 'no-absmag' };
  }
  const photometry = imputed.source === 'no_light'
    ? NO_LIGHT_PHOTOMETRY
    : litPhotometry(row, imputed, rowSpectral, avSolToStar(state.dustGrid, position.x, position.y, position.z));
  // README.md#promoted-companion-field-inheritance.
  const inheritAnchor = inheritedFrom(ctx);
  if (anchorStar !== null && anchorCatalogIdx !== null) {
    for (const probe of athygDoubleProbeNames(ctx, anchorStar)) {
      const dupIdx = state.index.existingOnProper(probe);
      if (dupIdx === undefined || dupIdx === anchorCatalogIdx) continue;
      const dup = state.existingStars[dupIdx];
      if (dup.x === anchorStar.x && dup.y === anchorStar.y && dup.z === anchorStar.z) {
        throw new Error(
          `${row.systemId} ${row.comp}: ${dup.originKey} ("${probe}") sits bit-identically on its anchor `
            + `${anchorStar.originKey}, reached by name alone — a membership record for this component `
            + 'with no identifier the row resolves (README.md#collocated-double-refusal)',
        );
      }
    }
  }
  let flags = FLAG_BINARY_COMPANION_ONLY;
  if (usesSynth) flags |= FLAG_BINARY_COMPANION_SYNTHETIC;
  if (photometry.kind === 'no-light') flags |= FLAG_NO_LIGHT;

  const conIndex = state.conAssignment.indexAt(position.x, position.y, position.z);
  const desigCon = inheritAnchor === null
    ? NO_DESIGNATION_CON : inheritedDesignationCon(inheritAnchor.desigCon);

  const deferred = companionGaia === null ? undefined : state.deferred.get(companionGaia);
  if (deferred !== undefined && deferred.hip !== null && companionHip !== null && deferred.hip !== companionHip) {
    throw new Error(
      `companion promotion: Gaia ${companionGaia} is HIP ${deferred.hip} on its deferred manifest row but HIP ${companionHip} on multiples.tsv ${row.systemId} ${row.comp}`,
    );
  }
  const hipHolder = companionHip === null ? undefined : state.deferredHipSources.get(companionHip);
  const mintedHip = companionGaia !== null && hipHolder !== undefined && hipHolder !== companionGaia ? null : companionHip;
  const designations: RowDesignations = deferred === undefined
    ? { hip: mintedHip, hd: null, hr: null, flam: null, hdAlt: [], hrAlt: [], gl: null, tyc: null, printedName: null }
    : { ...deferred, hip: deferred.hip ?? mintedHip };
  const own = inheritAnchor?.motion.kind === 'measured' ? null : state.ownMotion(
    { sourceId: companionGaia, hip: designations.hip, tyc: designations.tyc, gl: designations.gl }, starDistPc(position),
  );
  state.newStars.push({
    x: position.x, y: position.y, z: position.z,
    motion: own?.motion ?? (inheritAnchor?.motion.kind === 'measured' ? inheritAnchor.motion : NO_MOTION),
    absmag: photometry.absmag, ci: photometry.ci,
    ciObserved: photometry.kind === 'lit' && companionCiIsObservedVia(photometry.brightness.ci),
    spectral: photometry.spectral.info,
    physicalRadius: photometry.physicalRadius,
    conIndex,
    desigCon,
    flags,
    iauName: null,
    eponym: null,
    bayer: null,
    bayerSup: null,
    bayerComponent: null,
    gould: null,
    gouldHalf: null,
    aliases: [],
    ...designations,
    gaiaSourceId: companionGaia,
    spectDisplay: photometry.spectral.display,
    plxDistPc: null,
    plxVia: null,
    distVia: inheritAnchor?.distVia ?? null,
    vVia: null,
    syntheticId: usesSynth ? synthId : null,
    originKey: promotionOriginKey(row),
  });
  const newIdx = state.existingStarsLength + state.newStars.length - 1;
  const minted = state.newStars[state.newStars.length - 1];
  if (own !== null) state.ownMotions.set(minted, own);
  if (photometry.kind === 'lit') {
    registerLitMint(ctx, state, minted, photometry, idsInheritedFromAnchor);
  }
  state.minted.register(newIdx, { gaia: companionGaia, hip: designations.hip, synth: usesSynth ? synthId : null });
  return {
    kind: 'minted',
    idx: newIdx,
    synthetic: usesSynth,
    place: position.witness,
    brightness: photometry.brightness,
    constellationSplit: inheritAnchor !== null && conIndex !== inheritAnchor.conIndex,
  };
}

export interface PromotionInputs {
  ownMotion: OwnMotion;
  conAssignment: ConstellationAssignment;
  dustGrid: DustGrid;
  refusals: RefusalIndex;
  gaiaAstrometry: Map<string, CalibratedGaiaRow>;
  synthGaiaBridges: Map<string, string>;
  /** The walk's deferred rows by Gaia source: the record a keyed mint of that source ships as (../parse/README.md#per-row-pipeline). */
  deferred: ReadonlyMap<string, DeferredIdentity>;
}

export function promoteCompanions(
  multiplesRows: MultiplesTsvRow[],
  existingStars: Records<'named'>,
  inputs: PromotionInputs,
): {
  newStars: NamedStar[]; stats: PromotionStats; rows: PromotedRow[];
  rewrites: ReadonlyMap<NamedStar, Readonly<RecordRewrite>>; motions: SystemMotions;
} {
  const index = new SystemIndex(multiplesRows, existingStars);
  const state: PromotionState = {
    ...inputs,
    index,
    existingStars,
    existingStarsLength: existingStars.length,
    newStars: [],
    minted: new MintedIds(),
    gaiaPhotometryByBackingSource: new Map(),
    anchorDimCandidates: [],
    litMints: new Map(),
    existingDimMembers: new Set(),
    recuratedMembers: new Map(),
    rewrites: new Map(),
    ownMotions: new Map(),
    deferredHipSources: new Map([...inputs.deferred.values()].flatMap((d) => (d.hip === null ? [] : [[d.hip, d.gaiaSourceId] as const]))),
  };
  const starAt = (idx: number): NamedStar =>
    idx < existingStars.length ? existingStars[idx] : state.newStars[idx - existingStars.length];

  const { promoted, slots, systemic, noLightAnchors } = walkCursors(index, state, starAt);

  const reHomed = reHomeInnerPairs(index.groups.values(), slots, state.minted, (row) => ownRecordIdx(index, state.minted, row, rowSyntheticId(row, null)), (idx) => idx >= existingStars.length, starAt);
  const placedBy = new Map(reHomed.map(({ idx, witness }) => [idx, witness]));
  for (const { outcome } of promoted.values()) {
    if (outcome.kind === 'minted') outcome.place = placedBy.get(outcome.idx) ?? outcome.place;
  }
  systemic.reconcile(starAt);
  const stillMembers = lendSystemMotion(systemMembers(index, state.minted, multiplesRows), starAt);
  for (const { cand, n, radius } of splitBlends(state.gaiaPhotometryByBackingSource.values())) {
    adjustMinted(cand.brightness, { pass: 'blend-split', n });
    recordRewrite(state, cand.star, 'blend-split', radius);
  }
  const dimmed = dimAnchors(state.anchorDimCandidates, starAt);
  for (const { anchor, anchorAbsmag, anchorRadius, reSplit, members } of dimmed.dims) {
    for (const { cand, absmag, radius } of reSplit) {
      if (cand.minted !== null) adjustMinted(cand.minted, { pass: 'anchor-re-split', anchorIdx: cand.anchorIdx });
      recordRewrite(state, cand.member, 'anchor-re-split', radius, cand.minted === null
        ? { pass: 'anchor-re-split', anchorIdx: cand.anchorIdx, absmag } : undefined);
    }
    recordRewrite(state, anchor, 'anchor-dimmed', anchorRadius, { pass: 'anchor-dimmed', absmag: anchorAbsmag, members });
  }

  const rows = multiplesRows.map((row) => {
    const r = promoted.get(row);
    if (r === undefined) throw new Error(`promotion recorded no outcome for ${row.systemId}/${row.comp}`);
    return r;
  });
  return {
    newStars: state.newStars, stats: promotionStats(reHomed, dimmed.verdicts, noLightAnchors), rows, rewrites: state.rewrites, motions: { own: state.ownMotions, still: stillMembers },
  };
}

/** The record that is the row's own star, held or minted. */
function ownRecordIdx(index: SystemIndex, minted: MintedIds, row: MultiplesTsvRow, synthKey: string): number | null {
  return index.findOwn(row)?.idx ?? minted.ownOf(row, synthKey);
}

/** Every record a row names as its own star, under its system. */
function* systemMembers(index: SystemIndex, minted: MintedIds, rows: readonly MultiplesTsvRow[]): Iterable<SystemMember> {
  for (const { row, synthKey, system } of systemRows(rows)) {
    const idx = ownRecordIdx(index, minted, row, synthKey);
    if (idx !== null) yield { system, idx };
  }
}

function promotionStats(
  reHomed: readonly ReHomed[], dimVerdicts: readonly { verdict: AnchorDimVerdict }[], noLightAnchors: number,
): PromotionStats {
  const dim = fold(ANCHOR_DIM_VERDICTS, dimVerdicts, (v) => v.verdict);
  return {
    companionRepositionedInnerToParent: reHomed.length,
    companionAnchorNoLight: noLightAnchors,
    companionBlendDimSkipped: dim.skipped,
    companionBlendDimUnfit: dim.unfit,
    companionBlendDimOutside: dim.outside,
    companionBlendDimGaiaResolved: dim['gaia-resolved'],
    companionBlendDimBeyondSeparation: dim['beyond-separation'],
    companionBlendDimMisfit: dim.misfit,
  };
}

/** The cursor walk: every row's outcome, plus what the post-passes read off it. */
function walkCursors(
  index: SystemIndex,
  state: PromotionState,
  starAt: (idx: number) => NamedStar,
): {
  promoted: Map<MultiplesTsvRow, PromotedRow>; slots: ComponentSlots; systemic: SystemicGroups; noLightAnchors: number;
} {
  const promoted = new Map<MultiplesTsvRow, PromotedRow>();
  const record = (r: PromotedRow): void => {
    if (promoted.has(r.row)) throw new Error(`promotion decided ${r.row.systemId}/${r.row.comp} twice`);
    promoted.set(r.row, r);
  };
  const slots = new ComponentSlots();
  const systemic = new SystemicGroups();
  let noLightAnchors = 0;
  const keyAt = (idx: number | null): string | null => (idx === null ? null : starAt(idx).originKey);
  const unpaired = (row: MultiplesTsvRow): PromotedRow => (
    {
      row, via: 'unpaired', outcome: { kind: 'unpaired' }, anchor: null, systemAnchor: null,
      synthKey: rowSyntheticId(row, null),
    }
  );
  const escaped = new Set<MultiplesTsvRow>();
  const escapeCursorPrimary = (cursor: PairCursor): number | null => {
    const anchor = escapeAnchorOf(cursor, index);
    if (anchor === null) return null;
    const synthKey = rowSyntheticId(anchor.primary, null);
    const outcome = promoteCursorPrimary(anchor.primary, anchor.system, synthKey, state);
    const systemKey = anchor.system.star.originKey;
    record({ row: anchor.primary, via: 'escape', outcome, anchor: systemKey, systemAnchor: systemKey, synthKey });
    escaped.add(anchor.primary);
    return placedRecordIdx(outcome);
  };

  for (const cursor of index.groups.values()) {
    // A standalone row is no side of a WDS pair, so it has no pair geometry to promote on.
    if (cursor.primary === null) {
      for (const row of cursor.secondaries) record(unpaired(row));
      continue;
    }

    // A mint of the primary's own first: 40 Eri B, minted in the BC group,
    // anchors BD, and a copied identifier would name its donor instead.
    const primarySynthKey = rowSyntheticId(cursor.primary, null);
    const earlierMint = state.minted.ownOf(cursor.primary, primarySynthKey);
    let primaryCatalogIdx = earlierMint ?? index.findExistingPrimary(cursor.primary);
    const cursorRoot = wdsRootOf(cursor.primary.systemId);
    const rootAnchor = anchorOf(index, cursor.primary);
    if (
      earlierMint === null && primaryCatalogIdx !== null && standsOnAnother(cursor.primary, index.findOwn(cursor.primary)?.idx ?? null, rootAnchor)
      && /^[A-Z]$/.test(cursor.primary.comp) && !copiesOwnCompanion(cursor.primary, cursor.secondaries)
    ) {
      // README.md#blended-identifier-escape.
      const escapedIdx = escapeCursorPrimary(cursor);
      if (escapedIdx !== null) {
        primaryCatalogIdx = escapedIdx;
      }
    }
    if (primaryCatalogIdx === null) {
      primaryCatalogIdx = state.minted.lookup(cursor.primary);
    }
    if (primaryCatalogIdx === null) {
      // Pair-row-primary escape: 40 Eri B is a primary in BC/BD/BE but never a
      // secondary of A, so the secondary loop never reaches it.
      primaryCatalogIdx = escapeCursorPrimary(cursor);
    }
    const anchorStar = primaryCatalogIdx !== null ? starAt(primaryCatalogIdx) : null;

    const anchorKey = keyAt(primaryCatalogIdx);
    const systemAnchorKey = rootAnchor?.star.originKey ?? null;
    if (!escaped.has(cursor.primary)) {
      record({
        row: cursor.primary,
        via: 'primary',
        outcome: anchorStar === null
          ? { kind: 'primary-unresolved' } : { kind: 'pair-anchor', ownStar: isRowStar(anchorStar, cursor.primary, primarySynthKey) },
        anchor: anchorKey, systemAnchor: systemAnchorKey,
        synthKey: primarySynthKey,
      });
    }
    if (primaryCatalogIdx !== null) slots.claimByPrimary(cursorRoot, cursor.primary.comp, primaryCatalogIdx);
    if (isNoLight(anchorStar)) noLightAnchors++;
    const parentIdx = parentRecordIdx(cursor.primary, slots, state.minted);
    const orbitPrimary = anchorStar ?? (parentIdx === undefined ? null : starAt(parentIdx));
    const placeSources = {
      pairOrigin: orbitPrimary ?? measuredPlace(cursor.primary) ?? index.componentPlace(cursorRoot, parentComponentToken(cursor.primary.comp)),
      frame: index.frameStar(cursorRoot),
    };

    for (const row of cursor.secondaries) {
      if (row.orbitRole !== 'secondary') {
        record(unpaired(row));
        continue;
      }
      const canonicalComp = canonicalCompLetter(cursor.primary.comp, row.comp);
      const synthKey = rowSyntheticId(row, cursor.primary.comp);
      const decided = (outcome: RowOutcome): PromotedRow => ({
        row, via: 'secondary', outcome, anchor: anchorKey, systemAnchor: systemAnchorKey, synthKey,
      });
      const wdsRoot = wdsRootOf(row.systemId);
      if (wdsRoot !== null && index.isUnresolvedCompound(row.comp, wdsRoot)) {
        record(decided({ kind: 'dropped', reason: 'compound-comp' }));
        continue;
      }
      const resolved = resolvePosition(row, cursor.primary, placeSources);
      if (resolved === 'beyond-tidal') {
        record(decided({ kind: 'dropped', reason: 'beyond-tidal-limit' }));
        continue;
      }
      const outcome = promoteRow(
        {
          row,
          anchorPrimaryRow: cursor.primary,
          anchorStar,
          orbitPrimary,
          systemAnchorStar: rootAnchor?.star ?? null,
          anchorCatalogIdx: primaryCatalogIdx,
          position: resolved,
          canonicalComp,
          synthKey,
          isPairRowPrimary: false,
        },
        state,
      );
      record(decided(outcome));
      const promotedIdx = placedRecordIdx(outcome);
      if (promotedIdx !== null) slots.claimBySecondary(wdsRoot, canonicalComp, promotedIdx);
      // post-passes/README.md#systemic-velocity.
      if (hasRenderableOrbit(row) && primaryCatalogIdx !== null) {
        const secIdx = componentRecordIdx(outcome);
        if (secIdx !== null && secIdx !== primaryCatalogIdx) {
          const root = wdsRoot ?? row.systemId;
          systemic.add(root, index.rootAnchor(root)?.catalogIdx ?? primaryCatalogIdx, primaryCatalogIdx, secIdx, row.q);
        }
      }
    }
  }
  return { promoted, slots, systemic, noLightAnchors };
}

/** The WDS root's anchor, for a row the system placement puts with it: placement/README.md#outside-the-anchors-group. */
function anchorOf(index: SystemIndex, primary: MultiplesTsvRow): SystemAnchor | undefined {
  const anchor = index.rootAnchor(wdsRootOf(primary.systemId));
  return anchor !== undefined && isInAnchorsGroup(primary, anchor.primaryRow) ? anchor : undefined;
}

interface EscapeAnchor {
  primary: MultiplesTsvRow;
  system: SystemAnchor;
}

function escapeAnchorOf(
  cursor: PairCursor,
  index: SystemIndex,
): EscapeAnchor | null {
  const primary = cursor.primary;
  if (primary === null) return null;
  // No own-identifier requirement: an id-less row mints an addressable
  // synth-<wds>-<comp> slot like any identifier-less secondary, and the gates
  // in promoteCursorPrimary are position and brightness rather than identity.
  const system = anchorOf(index, primary);
  if (!system) return null;
  if (system.primaryRow === primary) return null;  // would self-promote
  return { primary, system };
}

function promoteCursorPrimary(
  primary: MultiplesTsvRow,
  anchor: SystemAnchor,
  synthKey: string,
  state: PromotionState,
): RowOutcome {
  const position = resolveEscapePosition(primary, { row: anchor.primaryRow, at: anchor.star });
  if (position === 'beyond-tidal') return { kind: 'dropped', reason: 'beyond-tidal-limit' };
  if (position === null) return { kind: 'dropped', reason: 'collocated-primary' };
  return promoteRow(
    {
      row: primary,
      anchorPrimaryRow: anchor.primaryRow,
      anchorStar: anchor.star,
      orbitPrimary: anchor.star,
      systemAnchorStar: anchor.star,
      anchorCatalogIdx: anchor.catalogIdx,
      position,
      canonicalComp: primary.comp,
      synthKey,
      isPairRowPrimary: true,
    },
    state,
  );
}

/** The record a secondary's row is, minted now, earlier or held; null for one dropped. */
function componentRecordIdx(outcome: RowOutcome): number | null {
  switch (outcome.kind) {
    case 'minted':
    case 'adopted': return outcome.idx;
    case 'dropped':
    case 'primary-unresolved':
    case 'unpaired':
    case 'pair-anchor': return null;
  }
}

/** The record a row minted. */
function placedRecordIdx(outcome: RowOutcome): number | null {
  return outcome.kind === 'minted' ? outcome.idx : null;
}
