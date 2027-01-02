// Membership-manifest reader: one resolver per row — parallax cascade, its two
// override layers, direction cascade and the rest — folded into the in-memory
// Star records every downstream builder step reads. See scripts/catalog/README.md.

import { heldWhereMeasured, positionAt } from '../measured-position/measured-position-pure';
import {
  CATALOG_SCENE_EPOCH,
  FLAG_IS_SOL,
  NO_CONSTELLATION_INDEX,
  SOLAR_BV_FALLBACK,
  type ApsisRow,
  type DistVia,
  type Flamsteed,
} from '../../../src/catalog-format/record/catalog-pure';
import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { CitedValue } from '../cascade-result';
import type { ObservedMaximum } from './pulsation-anchor/pulsation-anchor-pure';
import type { SimbadRecordKeys } from '../simbad/simbad-namespace-ladder-pure';
import {
  SPECTRAL_UNKNOWN,
  type SpectralInfo,
} from '../../../src/catalog-format/spectral/spectral-classify';
import {
  type SimbadSpectralIndex,
  type SpectralSources,
  emptySimbadSpectralIndex,
  resolveSpectralInfo,
} from '../spectral/spectral-resolve';
import {
  physicalRadius,
  resolveApsisTeff,
  spectralClassCi,
  spectralClassColorIsDerivable,
} from '../../../src/catalog-format/spectral/physical-radius';
import {
  emptyDirectionSources,
  resolveDirection,
  type DirectionSources,
} from '../distance/direction-cascade';
import { KM_S_TO_PC_YR, type StarMotion } from '../distance/velocity';
import {
  keptRadialVelocity, motionAsCurated, positionOnMotion, resolveProperMotion, spaceMotion, type ResolvedProperMotion, type SpaceMotion,
} from '../distance/space-motion';
import { lookupCns5Astrometry } from '../classic-ids/classic-ids-parse';
import { resolveParallax } from '../distance/parallax/parallax-cascade';
import type { RecordIdentifiers } from '../lineage/identity/identity-pure';
import {
  shippedDistVia,
  type DeferredPlacement, type ParkedPlacement,
  type PlacedPlacement,
} from '../distance/placement-lineage-pure';
import {
  emptyPairMemberParallaxIndex,
  lookupPairMemberParallax,
  type PairMemberParallaxIndex,
} from '../distance/parallax/pair-member-parallax';
import { avSolToStar, type DustGrid } from '../distance/dust/dust-deextinction-pure';
import { GAIA_APSIS } from '../record/gaia-apsis-source';
import type { BrightnessColour, DustStep, ShippedBrightness } from '../photometry/brightness-colour-lineage-pure';
import type { Size } from '../spectral/size-lineage-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import {
  emptySimbadValueIndex,
  lookupSimbadValues,
  type SimbadValueIndex,
} from '../simbad/simbad-values-parse';
import {
  clearerCatalogue,
  printedV,
  printedVLookups,
  resolveVMagnitude,
  type VMagnitudeSources,
  type VVia,
} from '../photometry/v-magnitude-pure';
import {
  emptyGlieseIndex,
  lookupGlieseOwnRow,
  type GlieseIndex,
} from '../gliese-parse-pure';
import { tycho2ColourOf, type MatchedEntries } from '../photometry/gaia-photometry/star-colour-pure';
import { NO_GCVS, type GcvsIndex } from './gcvs/gcvs-index';
import { publishedOf } from './gcvs/gcvs-light-pure';
import type { VRange } from './gcvs/gcvs-parse';
import { ciIsObserved, resolveColourIndex } from '../photometry/colour-index/colour-index-pure';
import type { GspcColour } from '../photometry/colour-index/gspc-parse';
import { printedByHip, type PrintedHipValue } from '../photometry/hip-photometry-parse-pure';
import { isSolRecord, type ManifestRecord } from '../membership/membership-manifest-tsv';
import type { CuratedRecords } from '../record/curated-records';
import { type ConstellationAssignment } from './constellations/constellations';
import type { DesignationCon } from '../classic-ids/designation-constellation/designation-constellation-pure';
import {
  isBailerJonesEligible,
  refineDistance,
  type BailerJonesIndex,
  type RefinedDistance,
} from '../distance/refinement/distance-overrides-pure';
import { walkStatsFold, type WalkStats } from './walk-stats-pure';

/** The one curated placement is Sol, with no parallax to refine. */
const AT_ORIGIN: RefinedDistance = { distPc: 0, published: null, bailerJones: { kind: 'not-applied' }, lmc: 'outside_cone' };

// A row still farther than this after every override fails the walk. Every
// kinematic-override target distance must stay below it or its population
// fails here — distance/refinement/distance-overrides-pure.test.ts pins
// LMC_DISTANCE_PC < MAX_DIST_PC.
export const MAX_DIST_PC = 50_000;

/** A record as the walk builds it; the naming step attaches `NamingFields` (../record/README.md#field-groups). */
export interface WalkedStar {
  x: number; y: number; z: number;
  /** Equatorial Cartesian, Sol at origin. The runtime epoch-advance pass reads it once at load to propagate
   *  positions off the J2016.0 baseline. */
  motion: StarMotion;
  absmag: number;
  ci: number;
  /** Build-time only: `ci` is a measurement with the Sol-to-star reddening taken out, so a move to another A_V changes it. */
  ciObserved: boolean;
  /** Build-time only: the record write packs it into its two class bytes. */
  spectral: SpectralInfo;
  physicalRadius: number;  // solar radii
  /** IAU-positional membership, computed from this record's own resolved
   *  position — catalog byte 34. Only Sol carries
   *  `NO_CONSTELLATION_INDEX`: it sits at the origin and has no direction. */
  conIndex: number;
  /** The bits fixed at creation; `encodeCatalog` adds the derived ones (../record/README.md). */
  readonly flags: number;
  hip: number | null;
  hd: number | null;
  hr: number | null;
  /** Further HD / HR numbers naming this star — the manifest's `hd_alt` /
   *  `hr_alt` cells, which the classic-ID label merge filled where an overlay
   *  cell asserted more than the field could hold
   *  (`../classic-ids/label-merge/README.md`). Never written to the
   *  binary: they reach the runtime through the search index and the SID
   *  ledger through `starDesignations`. */
  hdAlt: number[];
  hrAlt: number[];
  flam: Flamsteed | null;
  gl: string | null;
  /** Tycho-2 designation. Build-time only — never written to the binary; it
   *  exists so a record reaches the SIMBAD TYC namespace, the largest of the
   *  four and the only one covering objects SIMBAD holds no Gaia id for. */
  tyc: string | null;
  gaiaSourceId: string | null; // Gaia DR3 source_id as decimal string; >2^53, never coerce to number
  spectDisplay: string | null; // cleaned-up spectral string for tooltip display
  /** Build-time-only diagnostics: the parallax cascade's own inversion, before
   *  any override layer fires, and the tier that supplied it. The post-build
   *  distance-regression check measures override drift against them; neither
   *  is written to the binary. Null on Sol (distance zero by construction) and
   *  on records minted rather than walked. */
  plxDistPc: number | null;
  plxVia: DistVia | null;
  /** Which parallax tier (or override layer) this record's distance came from.
   *  Build-time only, like `vVia`, and `null` on the same terms: a promoted
   *  companion with no anchor to inherit a tier from was placed by no cascade.
   *  The optical-double suppression reads it to ask whether a separation is
   *  trustworthy. */
  distVia: DistVia | null;
  /** Which cascade tier supplied the V this record's absmag was derived from,
   *  `null` on records minted rather than read (promoted companions). Read by
   *  companion promotion's flux conservation, which may only subtract a
   *  companion's light from a magnitude that blends the system —
   *  `vTierIsSystemBlend` in ../photometry/v-magnitude-pure.ts. */
  vVia: VVia | null;
  /** The V range a pulsating star's absmag is the middle of, as seen from Sol through the dust; null where its V came from any other tier. */
  vRange: VRange | null;
  /** A dust-dimmed star's published temperature, K, which the record is drawn and sized with in place of its Apsis Teff. */
  publishedTeffK: number | null;
  /** Build-time-only synthetic identifier. See
   *  ../companions/README.md#companion-promotion-from-databinariesmultiplestsv
   *  `data/binaries/multiples.tsv`. */
  syntheticId: string | null;
  /** Build-time-only lineage origin key
   *  (../lineage/identity/README.md). */
  originKey: string;
}

/** What the naming step attaches: the ladder's tiers, aliases and designation constellation. */
export interface NamingFields {
  /** The constellation this star's designation is named for — editorial, not
   *  positional, so it diverges from `conIndex` where a boundary has since
   *  moved past the star. `NO_CONSTELLATION_INDEX` when unknown, in which case
   *  designations fall back to `conIndex`. The IAU WGSN designation the
   *  naming ladder resolves states it, else IV/27A keyed on HD/HIP, else (filled
   *  by the GCVS pass, after the sort) a GCVS designation's own trailing
   *  abbreviation. See ./constellations/README.md#positional-constellation-membership. */
  desigCon: DesignationCon;
  /** IAU WGSN approved name — the ladder's authority tier. */
  iauName: string | null;
  /** A published designation no structured source states, carried as a
   *  string (`Ross 128`, `Cygnus X-1`) — /docs/star-naming.md#2-authority--one-source-approves-names-everything-else-compiles-them. */
  eponym: string | null;
  /** Bayer letter as the Unicode glyph — Greek (`α`) or the bare Latin
   *  overflow series (`p`). */
  bayer: string | null;
  bayerSup: number | null;
  /** `κ Her` names component A, so NEC's row for the B component states it —
   *  and the letter then renders unconditionally, where a WDS letter renders
   *  only to break a tie (/docs/star-naming.md#3-the-ladder). */
  bayerComponent: string | null;
  gould: number | null;
  /** Serpens' Gould halves are numbered separately (`4 G. Ser Cau`). */
  gouldHalf: string | null;
  /** Published spellings that resolve a search and never display — a name
   *  the ladder displaced, or an approved alternate. Only strings no
   *  structure implies (/docs/star-naming.md#5-aliases--ship-what-cannot-be-derived-derive-what-can). */
  aliases: string[];
}

export type NamedStar = WalkedStar & NamingFields;

/** What the GCVS step attaches, after the sort. */
export interface VariableFields {
  periodDays: number;       // 0 = not a variable known to GCVS
  amplitudeMag: number;     // 0 if not variable
  varType: number;          // VAR_TYPE_* enum from classifyGcvsVarType
  gcvsEpochJd: number | null; // GCVS's M0, whose meaning varies by class (/data/gcvs/README.md#ingest); null when not stated
  pairComponent: boolean;   // its GCVS type names a close pair, whichever component varType took
  gcvsName: string | null;  // GCVS designation (R CrB, VY CMa, V0645 Cen); null when not cross-matched
}

/** What the pulsation anchor attaches, after GCVS. */
export interface PhaseFields {
  maximum: ObservedMaximum | null; // null on any star whose phase is not anchored
}

/** What the sorted stage attaches from geometric binary inference. */
export interface MultiplicityFields {
  companionIdx: number;     // the directed nearest record within BINARY_MAX_SEP_PC; -1 = none
}

export type Star = NamedStar & VariableFields & PhaseFields & MultiplicityFields;

/** What a shipped row's build-log samples quote that no lineage type records. */
export interface ShippedFacts {
  /** The distance the override stack settled on. */
  readonly distPc: number;
  /** The space velocity before any clamp. */
  readonly speedKmS: number;
}

/** The manifest's identifier cells a walked record carries, which a deferred row's companion carries in its place. */
export type RowDesignations = Pick<WalkedStar, 'hip' | 'hd' | 'hr' | 'flam' | 'hdAlt' | 'hrAlt' | 'gl' | 'tyc'>;

export interface DeferredIdentity {
  readonly designations: RowDesignations;
  readonly gaiaSourceId: string | null;
  /** What promotion mints the component on: its Gaia source, or its synthetic id where it has none. */
  readonly mintKey: string;
}

function rowDesignations(row: ManifestRecord): RowDesignations {
  return {
    hip: row.hip, hd: row.hd, hr: row.hr, flam: row.flam, hdAlt: row.hdAlt, hrAlt: row.hrAlt, gl: row.gl, tyc: row.tyc,
  };
}

/** One manifest row resolved: parked, deferred to the companion promotion
 *  mints for it, or a record with the provenance of each field. No row is
 *  dropped — a row past MAX_DIST_PC throws. */
export type RowOutcome =
  | {
    readonly kind: 'parked';
    readonly placement: ParkedPlacement;
    readonly brightness: BrightnessColour | null;
  }
  | {
    readonly kind: 'deferred';
    readonly placement: DeferredPlacement;
    readonly brightness: null;
    readonly identity: DeferredIdentity;
  }
  | {
    readonly kind: 'shipped';
    readonly placement: PlacedPlacement;
    readonly brightness: ShippedBrightness;
    readonly size: Size;
    readonly star: WalkedStar;
    readonly facts: ShippedFacts;
  };

/** Every reference table a readStars walk consumes, as one bundle.
 *
 *  `loadReadStarsInputs` assembles the production set and satisfies this whole
 *  interface, so no caller can drop a table by miscounting arguments. A test supplies the subset its case
 *  needs and the rest degrade to empty. */
export interface ReadStarsOptions {
  conAssignment: ConstellationAssignment;
  /** `CURATED_RECORDS` — every cascade's curated tier. Absent parks Sol. */
  curatedRecords?: CuratedRecords;
  bailerJones: BailerJonesIndex;
  simbadSpectral?: SimbadSpectralIndex;
  /** `SPTYPE_OVERRIDES` — the spectral resolver's curated tier. */
  sptypeOverrides?: SpectralSources['sptypeOverrides'];
  /** Bibcoded SIMBAD values over the per-field value cohort (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) — the rv cascade's bottom
   *  tier. Absent leaves its rows on a zero radial term. */
  simbadValues?: SimbadValueIndex;
  apsisMap?: Map<string, ApsisRow>;
  /** Gaia synthetic Johnson B−V per source_id — the ci cascade's tier below
   *  the Table-5.9 relation. */
  gspcMap?: Map<string, GspcColour>;
  directions?: DirectionSources;
  /** `matchedEntries`: the Tycho-2 entry of a source whose record names none. */
  matchedTycs?: MatchedEntries;
  /** Printed Johnson V per HIP — the V cascade's bright tier. Absent leaves
   *  every saturated row on the tier below, which shows up as vVia drift
   *  against the pinned count snapshot. */
  hipVMag?: Map<number, PrintedHipValue>;
  /** Printed Johnson B−V per HIP — the ci cascade's printed tier, and the
   *  only measured colour reaching rows with no Gaia source at all. */
  hipBv?: Map<number, PrintedHipValue>;
  /** Printed Gliese 1991 (/data/papers/index.md#gliese1991) V/70A
   *  values keyed on the record's own `gl` — the V cascade's tier below
   *  Tycho-2, and the only one reaching the GJ-only cohort. Absent parks those rows. */
  gliese?: GlieseIndex;
  /** Sources whose Gaia fit is curated out (`ASTROMETRY_EXCLUSIONS`), which the proper-motion rule refuses. */
  excludedGaiaFits?: ReadonlySet<string>;
  /** Absent, no star is known to be dimmed by its own dust. */
  gcvs?: GcvsIndex;
  /** Anchor-grade parallaxes of each record's own bound siblings — the
   *  cascade's tier below SIMBAD. Absent parks the rows it would have
   *  rescued. */
  pairMemberParallax?: PairMemberParallaxIndex;
  /** README.md#per-row-pipeline. */
  companionGaiaSources?: ReadonlySet<string>;
  /** HD → the synthetic id of the companion a same-as edge calls that star: README.md#per-row-pipeline. */
  bridgedCompanions?: (hd: number) => string | undefined;
  /** Each Gaia source's closest `multiples.tsv` companion, which the direction cascade's HIP2 gate reads. */
  closestCompanionArcsec?: ReadonlyMap<string, number>;
  dustGrid?: DustGrid | null;
}

/** See README.md#per-row-pipeline. */
export function readStars(
  manifest: Iterable<ManifestRecord>,
  options: ReadStarsOptions,
  onRow: (outcome: RowOutcome) => void,
): { stars: WalkedStar[]; stats: WalkStats } {
  const resolveRow = rowResolver(options);
  const stars: WalkedStar[] = [];
  const stats = walkStatsFold();
  for (const row of manifest) {
    const outcome = resolveRow(row);
    onRow(outcome);
    stats.add(outcome);
    if (outcome.kind === 'shipped') stars.push(outcome.star);
  }
  return { stars, stats: stats.result() };
}

/** Every absent table degraded to empty and the derived lookups built once;
 *  the resolver it returns takes one manifest row through every cascade
 *  (README.md#per-row-pipeline), reading nothing but its row. */
export function rowResolver({
  conAssignment,
  curatedRecords = () => null,
  bailerJones,
  simbadSpectral = emptySimbadSpectralIndex(),
  sptypeOverrides = new Map(),
  simbadValues = emptySimbadValueIndex(),
  apsisMap = new Map(),
  gspcMap = new Map(),
  directions = emptyDirectionSources(),
  matchedTycs = new Map(),
  hipVMag = new Map(),
  hipBv = new Map(),
  gliese = emptyGlieseIndex(),
  excludedGaiaFits = new Set(),
  gcvs = NO_GCVS,
  pairMemberParallax = emptyPairMemberParallaxIndex(),
  companionGaiaSources = new Set(),
  bridgedCompanions = () => undefined,
  closestCompanionArcsec = new Map(),
  dustGrid = null,
}: ReadStarsOptions): (row: ManifestRecord) => RowOutcome {
  const printedVLookup = printedVLookups(hipVMag, directions.tycho2, gliese);
  const spectralSources: SpectralSources = { simbad: simbadSpectral, sptypeOverrides };
  return (row) => {
    const { hip, gaiaSourceId } = row;
    const curated = curatedRecords(row);
    // Read off the manifest column, never re-derived: the binding is the one
    // the manifest justified (/docs/catalog-driver.md#31-the-membership-rule), and re-deciding
    // it here would re-run a cross-walk against reference tables that have
    // moved since.
    const gaiaRow = gaiaSourceId !== null
      ? directions.gaiaAstrometry.get(gaiaSourceId) ?? null
      : null;

    // Radial velocity through Gaia DR3 → bibcoded SIMBAD, feeding the
    // space-motion velocity's radial term.
    // See ../distance/radial-velocity/README.md.
    const simbadKeys: SimbadRecordKeys = {
      sourceId: gaiaSourceId,
      hip,
      tyc: row.tyc,
      gl: row.gl,
    };
    const simbadRow = lookupSimbadValues(simbadValues, simbadKeys);
    const rv = keptRadialVelocity(gaiaRow, simbadRow);

    const key = row.originKey;
    const ids: RecordIdentifiers = { tyc: simbadKeys.tyc, hip, hd: row.hd, gl: simbadKeys.gl, gaiaSourceId };

    const bridged = gaiaSourceId === null && hip === null && row.hd !== null ? bridgedCompanions(row.hd) : undefined;
    if (bridged !== undefined) {
      return {
        kind: 'deferred',
        placement: { kind: 'deferred-to-component', by: 'same-as', key, ids, mintKey: bridged },
        brightness: null,
        identity: { designations: rowDesignations(row), gaiaSourceId, mintKey: bridged },
      };
    }

    // Every distance inverts a parallax this build pulled itself. See
    // ../distance/parallax/README.md.
    const plxRes = resolveParallax(
      {
        gaia: gaiaRow,
        hip2: hip !== null ? directions.hip2.get(hip) ?? null : null,
        cns5: lookupCns5Astrometry(directions.cns5, simbadKeys.gl)?.parallax ?? null,
        gliese: lookupGlieseOwnRow(gliese, simbadKeys.gl),
        simbad: simbadRow?.parallax ?? null,
        pairMember: lookupPairMemberParallax(
          pairMemberParallax, gaiaSourceId, hip,
        ),
        curated: curated?.placement ?? null,
      },
    );
    if (plxRes.via === 'none' && gaiaSourceId !== null && companionGaiaSources.has(gaiaSourceId)) {
      return {
        kind: 'deferred',
        placement: { kind: 'deferred-to-component', by: 'gaia-source', key, ids, parallax: plxRes },
        brightness: null,
        identity: { designations: rowDesignations(row), gaiaSourceId, mintKey: gaiaSourceId },
      };
    }
    // Not a `dropped` gate: a park is a deliberate record-parity ledger entry (/docs/catalog-driver.md#61-record-parity).
    if (plxRes.via === 'none') {
      return { kind: 'parked', placement: { kind: 'parked-parallax', key, ids, parallax: plxRes }, brightness: null };
    }

    // V through the Riello 2021 (/data/papers/index.md#riello2021)
    // transform → printed HIP V → Tycho-2's reduced VT →
    // Gliese's printed Vmag → curated. See ../photometry/README.md. A row no
    // tier lights parks like one no tier places: a record needs both.
    const printed = printedV({
      printed_hip: hip === null ? [] : [hip],
      tycho2: simbadKeys.tyc === null ? [] : [simbadKeys.tyc],
      gliese: simbadKeys.gl === null ? [] : [simbadKeys.gl],
    }, printedVLookup);
    const tycho2Colour = tycho2ColourOf({ sourceId: gaiaSourceId, tyc: simbadKeys.tyc }, { tycho2: directions.tycho2, matched: matchedTycs });
    const vSources: VMagnitudeSources = {
      photometry: gaiaRow,
      tycho2Colour,
      printed,
      curatedV: curated?.vMagnitude ?? null,
      gcvsLight: gcvs.light(row),
    };
    const vRes = resolveVMagnitude(vSources);
    if (vRes.via === 'none') {
      return {
        kind: 'parked',
        placement: { kind: 'parked-no-v', key, ids, parallax: plxRes },
        brightness: { kind: 'v-only', key, v: vRes },
      };
    }

    // Astrometric solution through the Gaia 5p → HIP2 → Tycho-2 → CNS5 →
    // SIMBAD cascade. It is advanced to the scene epoch below, once the motion
    // the row carries is known; position is that direction × distance, both
    // float64 until the float32 pack at write time.
    const direction = resolveDirection(
      {
        ...simbadKeys, simbad: simbadRow?.astrometry ?? null, curated: curated?.direction ?? null,
        closestCompanionArcsec: gaiaSourceId === null ? null : closestCompanionArcsec.get(gaiaSourceId) ?? null,
      },
      directions,
    );
    // A record-parity park (/docs/catalog-driver.md#61-record-parity), not a drop: no tier states where this row is, so its
    // distance has nothing to multiply. Mostly HIPs on no Tycho-2 entry a bound
    // sibling placed and printed HIP photometry lit, which no positional tier
    // reaches — the SIMBAD values cohort holds no row for them.
    if (direction.via === 'none') {
      return {
        kind: 'parked',
        placement: { kind: 'parked-no-position', key, ids, parallax: plxRes, direction },
        brightness: { kind: 'v-only', key, v: vRes },
      };
    }
    const dirRes = direction.value;

    const origin = plxRes.via === 'curated' ? plxRes.value : null;
    const pm: ResolvedProperMotion = origin === null
      ? resolveProperMotion(dirRes, simbadKeys, gaiaRow, simbadRow, { directions, gliese, excludedGaiaFits })
      : motionAsCurated(dirRes);

    const plxDistPc = plxRes.via === 'curated' ? null : 1000 / plxRes.value.mas;
    const refined = plxRes.via === 'curated' ? AT_ORIGIN : refineDistance({
      gaiaSourceId: isBailerJonesEligible(gaiaSourceId, plxRes.via) ? gaiaSourceId : null, parallax: plxRes.value,
      raDeg: dirRes.position.raDeg, decDeg: dirRes.position.decDeg,
      pmRaMasyr: pm.motion?.pmRaMasyr ?? null, pmDecMasyr: pm.motion?.pmDecMasyr ?? null,
      published: publishedOf(vSources.gcvsLight).dist_pc ?? null,
    }, bailerJones);
    const dist = refined.distPc;
    const distVia = shippedDistVia({ ...refined, parallax: plxRes });

    if (dist > MAX_DIST_PC) {
      throw new Error(
        `readStars: ${row.originKey} settles at ${dist.toFixed(0)} pc via ${distVia}, past ` +
        `MAX_DIST_PC (${MAX_DIST_PC}) — a reference table disagrees with the tiers above it ` +
        '(../distance/refinement/README.md#layer-3--max_dist_pc-bounded-scope-cutoff).',
      );
    }

    // absmag derives from that V and the distance the whole override stack
    // settled on.
    let absmag = origin !== null
      ? origin.absoluteVMagnitude
      : absoluteMagnitude(vRes.value.vMag, dist);

    const { direction: dir } = heldWhereMeasured(positionAt(positionOnMotion(dirRes.position, pm), CATALOG_SCENE_EPOCH));
    const x = dir.x * dist;
    const y = dir.y * dist;
    const z = dir.z * dist;

    // Space-motion velocity from the direction tier's own position + the PM
    // resolved above + the final stack distance + the rv cascade's radial
    // term. The origin is forced to exactly zero so the advance pass leaves the
    // world origin fixed.
    const { motion, speedPcYr, band: speed }: SpaceMotion = origin !== null
      ? { motion: { kind: 'measured', x: 0, y: 0, z: 0 }, speedPcYr: 0, band: 'bound' }
      : spaceMotion(dirRes, pm, rv, dist);

    let apsis: CitedValue<ApsisRow> | null = null;
    if (gaiaSourceId) {
      const apsisRow = apsisMap.get(gaiaSourceId);
      if (apsisRow !== undefined) apsis = { value: apsisRow, ref: sourceRowRef(GAIA_APSIS, gaiaSourceId) };
    }
    const spectral = resolveSpectralInfo(
      { ...simbadKeys, curated: curated?.spectral ?? null, apsis }, spectralSources,
    );
    const spectInfo = spectral.via === 'none' ? SPECTRAL_UNKNOWN : spectral.value.info;
    const apsisTeff = resolveApsisTeff(apsis?.value);
    const publishedTeff = publishedOf(vSources.gcvsLight).teff_k ?? null;
    const citedApsisTeff = apsis === null || apsisTeff.teff === null
      ? null
      : { value: apsisTeff.teff.kelvin, ref: apsis.ref };

    // B−V through the Gaia relation → printed I/239 B−V → synthetic
    // photometry → intrinsic spectral class, else solar. Printed above synthetic
    // inverts /docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers — ../photometry/colour-index/README.md#the-ci-cascade.
    // The baked value only drives colour for no-Apsis stars, which is
    // why the derived tiers gate on apsisTeff.
    const gspc = gaiaSourceId ? gspcMap.get(gaiaSourceId) ?? null : null;
    const ciRes = resolveColourIndex({
      photometry: gaiaRow,
      tycho2Colour,
      gspc,
      printedHipBv: printedByHip(hipBv, hip),
      apsisTeff: citedApsisTeff,
      publishedTeff,
      spectralCi: spectralClassColorIsDerivable(spectInfo)
        ? { value: spectralClassCi(spectInfo), evidence: spectral.via === 'none' ? [] : spectral.evidence }
        : null,
      clearer: clearerCatalogue(vSources),
    });
    let ci = ciRes.via === 'none' ? SOLAR_BV_FALLBACK : ciRes.value.bMinusV;

    // Build-time de-extinction: absmag and an observed ci are
    // observed-convention (embed the real Sol→star A_V), so subtract
    // the map integral to recover intrinsic values the runtime raymarch
    // re-adds. Runs before physicalRadius so radii size off the
    // de-extincted (brighter) absmag. A spectral-derived or solar-fallback
    // ci is already intrinsic and must not be de-reddened (the same
    // contract companion-promotion's companionCiIsObserved gates on).
    let dust: DustStep | null = null;
    if (dustGrid) {
      const av = avSolToStar(dustGrid, x, y, z);
      const ciDereddened = ciIsObserved(ciRes.via);
      absmag -= av;
      if (ciDereddened) ci -= av / R_V;
      dust = { av, ciDereddened };
    }

    const radius = physicalRadius(absmag, spectInfo, publishedTeff?.value ?? null, apsisTeff.teff);

    // Byte 34 is positional: the IAU boundaries partition the whole sphere,
    // so it resolves for any direction, catalogued or not.
    const conIndex = origin !== null
      ? NO_CONSTELLATION_INDEX
      : conAssignment.indexAt(x, y, z);

    const names = rowDesignations(row);
    // Each field named, none spread: /scripts/util/heap-budget/README.md#buildcatalog.
    const star: WalkedStar = {
      x, y, z,
      motion,
      absmag, ci, ciObserved: ciIsObserved(ciRes.via),
      spectral: spectInfo,
      physicalRadius: radius.rSun,
      conIndex,
      flags: isSolRecord(row) ? FLAG_IS_SOL : 0,
      hip: names.hip, hd: names.hd, hr: names.hr, flam: names.flam, hdAlt: names.hdAlt, hrAlt: names.hrAlt,
      gl: names.gl, tyc: names.tyc,
      gaiaSourceId,
      spectDisplay: spectral.via === 'none' ? null : spectral.value.spectDisplay,
      plxDistPc,
      plxVia: plxRes.via,
      distVia,
      vVia: vRes.via,
      vRange: vSources.gcvsLight?.kind === 'pulsating' ? vSources.gcvsLight.vRange.value : null,
      publishedTeffK: publishedTeff?.value ?? null,
      syntheticId: null,
      originKey: row.originKey,
    };
    return {
      kind: 'shipped',
      placement: {
        kind: 'placed',
        key,
        parallax: plxRes,
        direction,
        pmRescue: pm.rescue,
        published: refined.published,
        bailerJones: refined.bailerJones,
        lmc: refined.lmc,
        rv: rv.rejected && rv.resolution.via !== 'none' ? { kind: 'rejected', rv: rv.resolution } : { kind: 'kept', rv: rv.resolution },
        speed,
      },
      brightness: { kind: 'shipped', key, v: vRes, spectral, ci: ciRes, dust },
      size: {
        key,
        ...(radius.route === 'published-teff' ? { radius, publishedTeff: publishedTeff!.ref } : { radius }),
        apsis: apsis === null ? null : { ref: apsis.ref, outOfWindow: apsisTeff.outOfWindow },
        classEvidence: spectral.via === 'none' ? [] : spectral.evidence,
      },
      star,
      facts: {
        distPc: dist,
        speedKmS: speedPcYr / KM_S_TO_PC_YR,
      },
    };
  };
}
