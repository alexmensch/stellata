// Loaders for every reference table readStars consumes. See README.md.

import type { DirectionSources } from '../distance/direction-cascade';
import type { DustGrid } from '../distance/dust/dust-deextinction-pure';
import { DUST_GRID } from '../distance/dust/dust-grid-source';
import { BAILER_JONES } from '../distance/refinement/bailer-jones-source';
import { GAIA_ASTROMETRY } from '../sources/gaia-astrometry-source';
import { calibrateGaiaRows } from '../distance/gaia-calibration/calibrated-row-pure';
import { GAIA_NSS, parseNssIndex } from '../sources/gaia-nss-source';
import { HIP2 } from '../sources/hip2-source';
import { GAIA_APSIS } from '../record/gaia-apsis-source';
import { SIMBAD_SPTYPE } from '../spectral/simbad-sptype-source';
import { SPTYPE_OVERRIDES } from '../spectral/sptype-overrides-source';
import { CURATED_RECORDS } from '../record/curated-records';
import { SIMBAD_VALUES } from '../simbad/simbad-values-source';
import { GAIA_GSPC } from '../photometry/colour-index/gspc-source';
import { matchedEntries, separatedEntries, type MatchedEntries } from '../photometry/gaia-photometry/star-colour-pure';
import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { TYCHO2 } from '../tycho2-source';
import { GLIESE } from '../gliese-source';
import { ASTROMETRY_EXCLUSIONS } from '../../binaries/load/astrometry-exclusions-source';
import { CNS5 } from '../classic-ids/cns5-source';
import { cns5AstrometryByGj } from '../classic-ids/classic-ids-parse';
import { createConstellationAssignment, iauEdgeRecords } from './constellations/constellations';
import { STELLARIUM } from './constellations/stellarium-source';
import { GAIA_HIP_XMATCH } from './gaia-hip-xmatch-source';
import { gcvsLights, readGcvsIndex } from './gcvs/gcvs-index';
import { dustDimmedSources } from './gcvs/gcvs-light-pure';
import { closestCompanionBySource } from '../distance/closest-companion-pure';
import { hdSyntheticBridges } from '../../sid/sid-pure';
import { loadStoredEdges } from '../../sid/stored-edges';
import { bridgedCompanions, companionOwnGaiaSources, readMultiplesTsv } from '../companions/multiples-row';
import { buildPairMemberParallaxIndex, unpulledSiblingsMessage } from '../distance/parallax/pair-member-parallax';
import { addMagnitudeTermAstrometry, readMagnitudeTermSourceIds } from '../membership/magnitude-term/magnitude-term';
import type { ReadStarsOptions } from './stars-parse';
import { GAIA_TYC_XMATCH } from './gaia-tyc-xmatch-source';
import { MEMBERSHIP_MANIFEST } from '../membership/membership-manifest-tsv';
import { artifactRows } from '../../util/sources/source';
import { stopwatch } from '../../util/stopwatch';

/** The inputs stage's count block: the size of each upstream table loaded. */
export type InputsCounts = {
  /** Total entries in the Bailer-Jones 2021
   *  (/data/papers/index.md#bailerjones2021) DR3 distance TSV (parsed map
   *  size). */
  bjEntries: number;
  /** Total entries in the Gaia DR3 Apsis TSV (parsed map size). */
  apsisEntries: number;
  /** Total entries in the Gaia DR3 synthetic-photometry TSV carrying both
   *  bands (parsed map size) — the ci cascade's synthetic-tier reach. */
  gspcEntries: number;
  /** Total entries in the SIMBAD sp_type TSV (parsed map size). */
  simbadSptypeEntries: number;
  /** Rows in `data/simbad/simbad_values.tsv` — the per-field value cohort (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers). */
  simbadValuesEntries: number;
  /** Total entries in the Gaia DR3 5p astrometry TSV
   *  (parsed map size) — direction-cascade tier 1 coverage. */
  gaiaAstrometryEntries: number;
  /** Total entries in the HIP2 van Leeuwen 2007
   *  (/data/papers/index.md#vanleeuwen2007) TSV (parsed map size) —
   *  direction-cascade tier 2 coverage, and the `hip2_parallax` tier's reach
   *  in the parallax cascade. */
  hip2Entries: number;
  /** Total entries in the printed-V slice of I/239/hip_main (parsed map
   *  size) — the V cascade's bright-tier coverage. */
  hipVMagEntries: number;
  /** Total printed B−V entries in the same slice — the ci cascade's
   *  printed-tier coverage. Lower than `hipVMagEntries` by the Hipparcos rows
   *  carrying a V with no colour. */
  hipBvEntries: number;
  /** Distinct Gaia DR3 source_ids carrying an NSS two-body orbit —
   *  input to the gaia_nss_systemic routing tag. */
  nssSourceIdEntries: number;
  /** Distinct TYCs across the two committed Tycho-2 tables (main wins on
   *  the identifiers both carry) — the direction / PM / V tier's reach. */
  tycho2Entries: number;
  /** CNS5 rows carrying a position AND the epoch to state it at, keyed on
   *  their own GJ — the direction cascade's CNS5 tier reach. */
  cns5AstrometryEntries: number;
  /** Rows in the committed Gliese 1991
   *  (/data/papers/index.md#gliese1991) V/70A slice — the V cascade's bottom
   *  tier's reach. */
  glieseEntries: number;
  /** Anchor-grade sibling parallaxes indexed off the kept-physical pair rows
   *  of multiples.tsv — the `pair_member_parallax` tier's reach. */
  pairMemberParallaxEntries: number;
  /** Why the rest of those pair-row sources are not candidates. These three
   *  plus `pairMemberParallaxEntries` are every source the index's per-root
   *  dedup admits, since a source the pull lacks fails the build, so the
   *  tier's reach is a partition rather than prose
   *  (`../distance/parallax/README.md#the-tiers-reach-is-bounded-by-measurement-quality-not-by-our-request`). */
  pairMemberSiblingNoParallax: number;
  pairMemberSiblingNotAnchorGrade: number;
  pairMemberSiblingBelowSnFloor: number;
};

/** The loaded form of `ReadStarsOptions`: every table present, none optional,
 *  so passing this bundle to `readStars` cannot omit one. Extends the walk's
 *  own option shape rather than restating it — a new table added there is a
 *  compile error here until this loader supplies it. */
export interface ReadStarsInputs extends Required<ReadStarsOptions> {
  dustGrid: DustGrid;
  counts: InputsCounts;
}

function timer(label: string): (summary: string) => void {
  console.log(`${label}...`);
  const elapsed = stopwatch();
  return (summary) => console.log(`  ${summary} in ${elapsed()}`);
}

function timed<T>(label: string, read: () => T, size: (value: T) => string): T {
  const done = timer(label);
  const value = read();
  done(size(value));
  return value;
}

async function readMatchedTycs(tycho2: DirectionSources['tycho2']): Promise<MatchedEntries> {
  const done = timer('Matching close pairs\' Tycho-2 entries to Gaia sources');
  const separated = separatedEntries(tycho2);
  const matched = matchedEntries(separated, artifactRows(MEMBERSHIP_MANIFEST), await GAIA_TYC_XMATCH.read(separated), GAIA_TYC_XMATCH);
  done(`${matched.size} sources by match, of ${separated.size} separated entries`);
  return matched;
}

export async function loadReadStarsInputs(): Promise<ReadStarsInputs> {
  const entries = (m: { size: number }) => `${m.size} entries`;

  const apsisMap = timed('Parsing Gaia DR3 Apsis astrophysical parameters', () => GAIA_APSIS.read(), entries);
  const gspcMap = timed('Parsing Gaia DR3 synthetic photometry', () => GAIA_GSPC.read(), entries);
  const { spectral: simbadSpectral, sourcedRows: simbadSptypeEntries } = timed(
    'Parsing SIMBAD sp_type catalogue',
    () => { const { spectral, xids } = SIMBAD_SPTYPE.read(); return { spectral, sourcedRows: xids.size }; },
    (s) => `${s.sourcedRows} source_id rows`,
  );
  const sptypeOverrides = SPTYPE_OVERRIDES.read();
  const simbadValues = timed(
    'Parsing SIMBAD bibcoded values', () => SIMBAD_VALUES.read(), (i) => `${i.rowCount} rows`,
  );

  const gaiaPublished = timed('Parsing Gaia DR3 astrometry (full catalog)', () => GAIA_ASTROMETRY.read(), entries);
  const done = timer('Parsing Gaia DR3 astrometry (magnitude term)');
  const { added, requested } = await addMagnitudeTermAstrometry(gaiaPublished, await readMagnitudeTermSourceIds());
  done(`${added} of ${requested} sources`);

  const directions: DirectionSources = {
    gaiaAstrometry: calibrateGaiaRows(gaiaPublished),
    hip2: timed('Parsing HIP2 van Leeuwen astrometry', () => HIP2.read().astrometry, entries),
    nss: timed(
      'Parsing Gaia DR3 NSS two-body source_ids', () => parseNssIndex(GAIA_NSS.read(), GAIA_NSS), (s) => `${s.size} source_ids`,
    ),
    tycho2: timed('Parsing Tycho-2 astrometry and BT/VT photometry', () => TYCHO2.read(), entries),
    cns5: timed('Parsing CNS5 astrometry', () => cns5AstrometryByGj(CNS5.read()), entries),
  };
  const matchedTycs = await readMatchedTycs(directions.tycho2);
  const { vmag: hipVMag, bv: hipBv } = timed(
    'Parsing printed Hipparcos V magnitudes and colours',
    () => HIP_PHOTOMETRY.read(),
    (p) => `${p.vmag.size} V / ${p.bv.size} B−V entries`,
  );
  const gliese = timed('Parsing printed Gliese V/70A values', () => GLIESE.read(), (g) => `${g.rowCount} rows`);

  const gcvs = timed(
    'Parsing GCVS variable-star catalogue', () => readGcvsIndex(GAIA_HIP_XMATCH.read().sources, directions),
    ({ sizes }) => `${sizes.gcvsEntries} entries with a period`,
  );

  const bailerJones = timed(
    'Parsing Bailer-Jones DR3 distance posteriors',
    () => BAILER_JONES.read(dustDimmedSources(gcvsLights(artifactRows(MEMBERSHIP_MANIFEST), gcvs))),
    (b) => `${entries(b.distPc)}, ${b.geometric.size} dust-dimmed stars on the geometric one`,
  );

  const multiples = readMultiplesTsv();
  const companionGaiaSources = companionOwnGaiaSources(multiples);
  const bridged = bridgedCompanions(multiples, hdSyntheticBridges(loadStoredEdges()));
  const closestCompanionArcsec = closestCompanionBySource(multiples);
  const pairMemberParallax = timed(
    'Indexing bound-pair sibling parallaxes',
    () => buildPairMemberParallaxIndex(multiples, directions.gaiaAstrometry),
    ({ entryCount, refused }) => `${entryCount} anchor-grade siblings; refused `
      + `no-parallax ${refused.noParallax}, `
      + `not-anchor-grade ${refused.notAnchorGrade}, `
      + `below-sn-floor ${refused.belowSnFloor}`,
  );
  if (pairMemberParallax.unpulled.length > 0) throw new Error(unpulledSiblingsMessage(pairMemberParallax.unpulled));

  const dustGrid = timed(
    'Loading dust grid for build-time de-extinction',
    () => DUST_GRID.read(),
    (g) => `loaded ${g.gridSize}³ voxel grid`,
  );

  const conAssignment = timed(
    'Decomposing the IAU B1875 constellation boundaries',
    () => createConstellationAssignment(iauEdgeRecords(STELLARIUM.read())),
    () => 'built the region grid',
  );

  const counts: InputsCounts = {
    bjEntries: bailerJones.distPc.size,
    apsisEntries: apsisMap.size,
    gspcEntries: gspcMap.size,
    simbadSptypeEntries,
    simbadValuesEntries: simbadValues.rowCount,
    gaiaAstrometryEntries: directions.gaiaAstrometry.size,
    hip2Entries: directions.hip2.size,
    hipVMagEntries: hipVMag.size,
    hipBvEntries: hipBv.size,
    nssSourceIdEntries: directions.nss.size,
    tycho2Entries: directions.tycho2.size,
    cns5AstrometryEntries: directions.cns5.size,
    glieseEntries: gliese.rowCount,
    pairMemberParallaxEntries: pairMemberParallax.entryCount,
    pairMemberSiblingNoParallax: pairMemberParallax.refused.noParallax,
    pairMemberSiblingNotAnchorGrade: pairMemberParallax.refused.notAnchorGrade,
    pairMemberSiblingBelowSnFloor: pairMemberParallax.refused.belowSnFloor,
  };

  return {
    curatedRecords: CURATED_RECORDS,
    bailerJones, apsisMap, gspcMap, simbadSpectral, sptypeOverrides, simbadValues, directions, matchedTycs,
    hipVMag, hipBv, gliese, excludedGaiaFits: new Set(ASTROMETRY_EXCLUSIONS.read().keys()), pairMemberParallax, companionGaiaSources, bridgedCompanions: bridged, closestCompanionArcsec, dustGrid, conAssignment, gcvs, counts,
  };
}
