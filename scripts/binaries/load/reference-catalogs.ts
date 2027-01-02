// Stage 1: every reference catalogue read through its declaration, assembled into the frozen ReferenceCatalogs. See README.md.

import type { Hip2AstrometryRow } from '../../catalog/sources/hip2-source';
import { HIP2 } from '../../catalog/sources/hip2-source';
import { GAIA_HIP_XMATCH } from '../../catalog/parse/gaia-hip-xmatch-source';
import { dustDimmedStars, NO_GCVS, readGcvsIndex, type GcvsIndex } from '../../catalog/parse/gcvs/gcvs-index';
import { GAIA_TYC_XMATCH } from '../../catalog/parse/gaia-tyc-xmatch-source';
import type { TycSources } from '../../catalog/parse/gaia-xmatch';
import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { GAIA_NSS } from '../../catalog/sources/gaia-nss-source';
import { HIP_CCDM } from '../../catalog/multiplicity/hip-ccdm-source';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import type { PrintedHipValue, ReferenceComponent } from '../../catalog/photometry/hip-photometry-parse-pure';
import { SIMBAD_WDS_XIDS } from '../../catalog/membership/binding/simbad-wds-xids-source';
import { bandCheck, type RowBand } from '../../refresh/pull/gates-pure';
import type { Check } from '../../util/emit-artifacts';
import { fold, prefixed } from '../../util/counts/tally-pure';
import type { ComponentKey, DiscovererKey, PairRowKey } from '../component-tokens-pure';
import {
  BLANK_RESCUE_OUTCOMES, rescueBlankComponents, type BlankRescueDecision,
} from './blank-rescue-pure';
import {
  COMPONENT_SPTYPE_OVERRIDES, OPTICAL_PAIR_REJECTIONS, ORB6_COMPONENT_OVERRIDES,
} from './curated-source';
import { mergeOneStarEntries, xidsOnKeptLetters, type CuratedCoincidence, type FiledName, type MergedEntry } from './coincident/coincident-companions-pure';
import { COINCIDENT_COMPANIONS } from './coincident/coincident-companions-source';
import { ASTROMETRY_EXCLUSIONS } from './astrometry-exclusions-source';
import { applyAstrometryExclusions, parseNssOrbits, type AstrometryExclusionOutcome, type NssOrbitRow } from './gaia-pure';
import {
  buildIndices, nssOrigins, parseCcdmIndex, type CcdmIndex, type IdentifierIndices,
  MOTIONLESS_OUTCOMES, motionlessOutcome,
} from './indices-pure';
import {
  buildMscLookup, type MscComponentRow, type MscOrbitRow, type MscSystemRow,
} from './msc-pure';
import { MSC_COMPONENTS, MSC_ORBITS } from './msc-source';
import { MSC_SYSTEMS } from './msc-systems-source';
import { joinSimbadWdsSpectra, parseSimbadWdsXids, typedWdsSources, type SimbadWdsXid, type TypedWdsObject } from './simbad-pure';
import { SIMBAD_WDS_SPTYPE } from './simbad-wds-sptype-source';
import {
  MSC_SYNTHESIS_OUTCOMES, applyOrb6ComponentOverrides, synthesizeMscInnerPairs, synthesizeOrb6OrphanPairs,
  type MscSynthesisOutcome, type Orb6OverrideOutcome,
} from './subdivide-pure';
import {
  dedupWdsPairRows, type Orb6Entry, type Orb6GradeOutcome, type Orb6Parse, type WdsDedupDecision,
  type WdsPair,
} from '../../wds/wds-pure';
import { ORB6 } from '../../wds/orb6-source';
import { WDS_SUMM } from '../../wds/wds-source';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { calibrateGaiaRows } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { MEMBERSHIP_MANIFEST, type ManifestRecord } from '../../catalog/membership/membership-manifest-tsv';
import { addMagnitudeTermAstrometry } from '../../catalog/membership/magnitude-term/magnitude-term';
import { magnitudeTermSourceIds } from '../../catalog/membership/magnitude-term/magnitude-term-pure';
import { TYCHO2 } from '../../catalog/tycho2-source';
import { GLIESE } from '../../catalog/gliese-source';
import { emptyGlieseIndex, type GlieseIndex } from '../../catalog/gliese-parse-pure';
import { CNS5 } from '../../catalog/classic-ids/cns5-source';
import { cns5AstrometryByGj, type Cns5Astrometry } from '../../catalog/classic-ids/classic-ids-parse';
import { SIMBAD_VALUES } from '../../catalog/simbad/simbad-values-source';
import { emptySimbadValueIndex, type SimbadValueIndex } from '../../catalog/simbad/simbad-values-parse';
import type { Tycho2Row } from '../../catalog/tycho2-parse';
import { artifactRows } from '../../util/sources/source';
import type { DirectionLookups } from '../../catalog/distance/direction-cascade';
import type { StarSources } from '../../catalog/distance/space-motion';
import { matchedEntries, separatedEntries } from '../../catalog/photometry/gaia-photometry/star-colour-pure';
import { WITHHELD_MANIFEST, buildManifestIndex, type ManifestStar } from './manifest-stars-pure';

/** Expected parse cardinalities, about 10% either side of the frozen
 *  catalogues; a new upstream release re-pins them deliberately. CCDM is the
 *  whole Hipparcos main catalogue's slice, not its double-star subset. */
export const ROW_BANDS = {
  wdsSumm: { min: 140_000, max: 174_000 },
  orb6: { min: 3_600, max: 4_500 },
  hipVMag: { min: 106_000, max: 130_000 },
  ccdm: { min: 100_000, max: 140_000 },
  hip2: { min: 106_000, max: 130_000 },
} as const satisfies Record<string, RowBand>;

/** README.md#the-manifest */
export type ManifestInput =
  | {
    readonly kind: 'read'; readonly records: Iterable<ManifestRecord>; readonly tycho2: ReadonlyMap<string, Tycho2Row>;
    readonly gliese: GlieseIndex; readonly cns5: ReadonlyMap<string, Cns5Astrometry>; readonly simbadValues: SimbadValueIndex; 
    /** GCVS matched to the stars `directions` places. */
    readonly gcvs: (directions: DirectionLookups) => GcvsIndex;
  }
  | { readonly kind: 'withheld' };

/** Everything Stage 1 read, before any of it is combined. */
export interface Stage1Inputs {
  readonly wdsSumm: readonly WdsPair[];
  readonly orb6: Orb6Parse;
  readonly orb6ComponentOverrides: ReadonlyMap<DiscovererKey, string>;
  readonly ccdm: CcdmIndex;
  readonly hip2: ReadonlyMap<number, Hip2AstrometryRow>;
  readonly hipToGaia: ReadonlyMap<number, string>;
  readonly hipMatchArcsec: ReadonlyMap<number, number>;
  readonly hipReferenceComponent: ReadonlyMap<number, ReferenceComponent>;
  readonly hipVMag: ReadonlyMap<number, PrintedHipValue>;
  readonly tycToGaia: TycSources;
  readonly nss: ReadonlyMap<string, NssOrbitRow>;
  readonly astrometry: ReadonlyMap<string, GaiaAstrometryRow>;
  readonly astrometryExclusions: ReadonlyMap<string, string>;
  readonly opticalPairRejections: ReadonlyMap<PairRowKey, string>;
  readonly coincidentCompanions: readonly CuratedCoincidence[];
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
  readonly simbadSptypeByOid: ReadonlyMap<number, string>;
  readonly componentSptypeOverrides: ReadonlyMap<ComponentKey, string>;
  readonly manifest: ManifestInput;
  readonly msc: {
    readonly systems: readonly MscSystemRow[];
    readonly orbits: readonly MscOrbitRow[];
    readonly components: readonly MscComponentRow[];
  };
}

export interface ReferenceCatalogs {
  /** The deduplicated WDS rows (two entries of one star merged, blank-components rows rescued to AB), then
   *  the ORB6 orphan pairs, then the MSC inner pairs. */
  readonly pairs: readonly WdsPair[];
  readonly synthesizedOrb6Pairs: readonly WdsPair[];
  readonly synthesizedMscPairs: readonly WdsPair[];
  /** Curated letters applied, blank rows under a rescued system aligned to AB. */
  readonly orb6: readonly Orb6Entry[];
  readonly indices: IdentifierIndices;
  /** README.md#the-manifest */
  readonly manifestStars: readonly ManifestStar[];
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
  readonly typedWdsSources: ReadonlyMap<string, TypedWdsObject>;
  /** Pair rows Stage 5 rejects before any measured tier, each with its reason. */
  readonly opticalPairRejections: ReadonlyMap<PairRowKey, string>;
  readonly wdsDedup: readonly WdsDedupDecision[];
  /** coincident/README.md */
  readonly coincidentCompanions: readonly CuratedCoincidence[];
  readonly mergedEntries: readonly MergedEntry[];
  readonly orb6Grades: readonly Orb6GradeOutcome[];
  readonly orb6Overrides: readonly Orb6OverrideOutcome[];
  /** One per source in the astrometry pull. */
  readonly astrometryExclusion: readonly AstrometryExclusionOutcome[];
  readonly blankRescue: readonly BlankRescueDecision[];
  readonly mscSynthesis: readonly MscSynthesisOutcome[];
  /** The row-band checks; the shell hands them to emitArtifacts. */
  readonly checks: readonly Check[];
}

function freezeAll<T extends object>(rows: readonly T[]): readonly T[] {
  for (const row of rows) Object.freeze(row);
  return Object.freeze(rows);
}

/** Every component letter a source other than the WDS summary and SIMBAD files something under. */
function* filedNames(inputs: Stage1Inputs, orb6: readonly Orb6Entry[]): Generator<FiledName> {
  for (const { wdsId, components } of orb6) yield { source: 'ORB6', wdsId, components };
  for (const { wdsId, prim, sec } of inputs.msc.systems) for (const components of [prim, sec]) yield { source: 'MSC', wdsId, components };
  for (const { wdsId, syst } of inputs.msc.orbits) yield { source: 'an MSC orbit', wdsId, components: syst };
  for (const { wdsId, comp } of inputs.msc.components) yield { source: 'the MSC component list', wdsId, components: comp };
  const keyed = { 'a curated spectral type': inputs.componentSptypeOverrides, 'a curated optical rejection': inputs.opticalPairRejections };
  for (const [source, rows] of Object.entries(keyed)) {
    for (const key of rows.keys()) {
      const [wdsId, components] = key.split('\t');
      yield { source, wdsId, components };
    }
  }
}

/** README.md#the-order-of-the-passes */
export function assembleReferenceCatalogs(inputs: Stage1Inputs): ReferenceCatalogs {
  const deduped = dedupWdsPairRows(inputs.wdsSumm);
  const overridden = applyOrb6ComponentOverrides(inputs.orb6.entries, inputs.orb6ComponentOverrides);
  const orphans = synthesizeOrb6OrphanPairs(deduped.pairs, overridden.entries);

  const exclusion = applyAstrometryExclusions(inputs.astrometry, inputs.astrometryExclusions);
  const srcToAstrometry = calibrateGaiaRows(exclusion.kept);
  const byDesignation = inputs.manifest.kind === 'withheld'
    ? { tycho2: new Map(), cns5: new Map(), gliese: emptyGlieseIndex(), simbadValues: emptySimbadValueIndex() }
    : inputs.manifest;
  const values: StarSources = {
    directions: {
      gaiaAstrometry: srcToAstrometry, hip2: inputs.hip2, nss: nssOrigins(inputs.nss), tycho2: byDesignation.tycho2, cns5: byDesignation.cns5,
    },
    gliese: byDesignation.gliese,
    simbadValues: byDesignation.simbadValues,
    excludedGaiaFits: new Set(inputs.astrometryExclusions.keys()),
  };
  const manifest = inputs.manifest.kind === 'withheld' ? WITHHELD_MANIFEST : buildManifestIndex(inputs.manifest.records, values);

  const msc = buildMscLookup(inputs.msc.systems, inputs.msc.orbits, inputs.msc.components);
  const oneStar = mergeOneStarEntries(deduped.pairs, inputs.coincidentCompanions, filedNames(inputs, overridden.entries));
  const simbadWdsXids = xidsOnKeptLetters(inputs.simbadWdsXids, oneStar.merged);
  const indices = buildIndices({
    hip2: inputs.hip2,
    hipToGaia: inputs.hipToGaia,
    hipMatchArcsec: inputs.hipMatchArcsec,
    hipReferenceComponent: inputs.hipReferenceComponent,
    hipVMag: inputs.hipVMag,
    hipToManifestGaia: manifest.hipToGaia,
    manifestHds: manifest.hds,
    manifestDesignations: manifest.designations,
    dustDimmed: inputs.manifest.kind === 'withheld' ? dustDimmedStars([], NO_GCVS) : dustDimmedStars(inputs.manifest.records, inputs.manifest.gcvs(values.directions)),
    manifestMotions: manifest.motionless,
    manifestHips: manifest.hips,
    values,
    tycToGaia: inputs.tycToGaia,
    matchedTycs: inputs.manifest.kind === 'withheld'
      ? new Map() : matchedEntries(separatedEntries(inputs.manifest.tycho2), inputs.manifest.records, inputs.tycToGaia, GAIA_TYC_XMATCH),
    srcToNss: inputs.nss,
    srcToAstrometry,
    excludedSources: new Set(inputs.astrometryExclusions.keys()),
    ccdm: inputs.ccdm,
    simbadWdsSpectra: joinSimbadWdsSpectra(inputs.simbadSptypeByOid, simbadWdsXids),
    componentSptypeOverrides: inputs.componentSptypeOverrides,
    msc,
  });

  const simbadWdsIds = new Set([...simbadWdsXids.values()].map((x) => x.wdsId));
  const rescue = rescueBlankComponents([...oneStar.pairs, ...orphans], overridden.entries, simbadWdsIds, orphans);
  const mscPairs = synthesizeMscInnerPairs(rescue.pairs, msc);

  return Object.freeze({
    pairs: freezeAll([...rescue.pairs, ...mscPairs.pairs]),
    synthesizedOrb6Pairs: freezeAll(orphans),
    synthesizedMscPairs: freezeAll(mscPairs.pairs),
    orb6: freezeAll([...rescue.orb6]),
    indices: Object.freeze(indices),
    manifestStars: manifest.stars,
    simbadWdsXids,
    typedWdsSources: typedWdsSources(inputs.simbadSptypeByOid, simbadWdsXids.values()),
    opticalPairRejections: inputs.opticalPairRejections,
    wdsDedup: Object.freeze([...deduped.decisions]),
    coincidentCompanions: inputs.coincidentCompanions,
    mergedEntries: Object.freeze([...oneStar.merged]),
    orb6Grades: Object.freeze([...inputs.orb6.grades]),
    orb6Overrides: Object.freeze([...overridden.outcomes]),
    astrometryExclusion: Object.freeze([...exclusion.outcomes]),
    blankRescue: Object.freeze([...rescue.decisions]),
    mscSynthesis: Object.freeze(mscPairs.outcomes),
    checks: Object.freeze([
      bandCheck('WDS summary parse', inputs.wdsSumm.length, ROW_BANDS.wdsSumm),
      bandCheck('ORB6 parse', inputs.orb6.entries.length, ROW_BANDS.orb6),
      bandCheck('Hipparcos V parse', inputs.hipVMag.size, ROW_BANDS.hipVMag),
      bandCheck('CCDM parse', inputs.ccdm.rows, ROW_BANDS.ccdm),
      bandCheck('HIP2 parse', inputs.hip2.size, ROW_BANDS.hip2),
    ]),
  });
}

/** Reads every Stage 1 input through its declaration, then assembles. A
 *  withheld manifest reads neither it nor the astrometry only it selects. */
export async function loadReferenceCatalogs(manifest: ManifestInput['kind']): Promise<ReferenceCatalogs> {
  const simbadXids = parseSimbadWdsXids(SIMBAD_WDS_XIDS.read());
  const hipMatch = GAIA_HIP_XMATCH.read();
  const hipparcos = HIP_PHOTOMETRY.read();
  const astrometry = GAIA_ASTROMETRY.read();
  const records = manifest === 'read' ? [...artifactRows(MEMBERSHIP_MANIFEST)] : [];
  await addMagnitudeTermAstrometry(astrometry, magnitudeTermSourceIds(records));
  return assembleReferenceCatalogs({
    wdsSumm: WDS_SUMM.read(),
    orb6: ORB6.read(),
    orb6ComponentOverrides: ORB6_COMPONENT_OVERRIDES.read(),
    ccdm: parseCcdmIndex(HIP_CCDM.read()),
    hip2: HIP2.read().astrometry,
    hipToGaia: hipMatch.sources,
    hipMatchArcsec: hipMatch.arcsec,
    hipReferenceComponent: hipparcos.referenceComponent,
    hipVMag: hipparcos.vmag,
    tycToGaia: await GAIA_TYC_XMATCH.read(),
    nss: parseNssOrbits(GAIA_NSS.read(), GAIA_NSS),
    astrometry,
    astrometryExclusions: ASTROMETRY_EXCLUSIONS.read(),
    opticalPairRejections: OPTICAL_PAIR_REJECTIONS.read(),
    coincidentCompanions: COINCIDENT_COMPANIONS.read(),
    simbadWdsXids: simbadXids,
    simbadSptypeByOid: SIMBAD_WDS_SPTYPE.read(),
    componentSptypeOverrides: COMPONENT_SPTYPE_OVERRIDES.read(),
    msc: { systems: MSC_SYSTEMS.read(), orbits: MSC_ORBITS.read(), components: MSC_COMPONENTS.read() },
    manifest: manifest === 'read'
      ? { kind: 'read', records, tycho2: TYCHO2.read(), gliese: GLIESE.read(), cns5: cns5AstrometryByGj(CNS5.read()), simbadValues: SIMBAD_VALUES.read(), gcvs: (directions) => readGcvsIndex(hipMatch.sources, directions) }
      : { kind: 'withheld' },
  });
}

/** README.md#checks-and-counts */
export function stage1Counts(c: ReferenceCatalogs) {
  const rescue = fold(BLANK_RESCUE_OUTCOMES, c.blankRescue, (d) => d.outcome);
  const msc = fold(MSC_SYNTHESIS_OUTCOMES, c.mscSynthesis, (o) => o);
  return {
    msc_orbits_unmapped: c.indices.msc.nOrbitsUnmapped,
    xwalk_hip_mag_rejected: c.indices.xwalkMagRejected.length,
    synthesized_orb6_orphan_pairs: c.synthesizedOrb6Pairs.length,
    synthesized_msc_inner_pairs: msc.synthesized,
    blank_components_rescued: rescue.rescued,
    ...prefixed('motionless_sources_', fold(MOTIONLESS_OUTCOMES, [...c.indices.motionlessSources.values()], motionlessOutcome)),
  };
}
