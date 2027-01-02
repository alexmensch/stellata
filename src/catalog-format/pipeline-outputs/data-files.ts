// Where the committed data/ files the pipeline writes land, repo-relative. See README.md.

export const DATA_FILES = {
  membershipManifest: 'data/membership/membership-manifest.tsv',
  componentLedger: 'data/membership/component-ledger.tsv',
  bindingReview: 'data/membership/binding-review.tsv',
  releaseManifest: 'data/membership/release-manifest.tsv',
  releaseManifestHead: 'data/membership/release-manifest-head.json',
  releaseChanges: 'data/membership/release-changes.tsv',
  releaseRekeys: 'data/membership/release-rekeys.tsv',
  pairReview: 'data/membership/pair-review.tsv',
  v70aListed: 'data/membership/v70a-listed.tsv',
  parkedLedger: 'data/membership/parked-ledger.tsv',
  labelFlips: 'data/classic-ids/label_flips.tsv',
  classicIdOverlay: 'data/classic-ids/classic_id_overlay.tsv',
  routeDisagreements: 'data/classic-ids/hd_hip_route_disagreements.tsv',
  rejectedBindings: 'data/classic-ids/rejected_bindings.tsv',
  tyc2Hd: 'data/classic-ids/tyc2_hd.tsv',
  crossIndex: 'data/classic-ids/cross_index.tsv',
  bsc5: 'data/classic-ids/bsc5.tsv',
  cns5: 'data/classic-ids/cns5.tsv',
  wgsnNec: 'data/iau-wgsn/NEC.csv',
  wgsnFaints: 'data/iau-wgsn/wgsnFaints.csv',
  wgsnNames: 'data/iau-wgsn/wgsn_names.tsv',
  wgsnDesignations: 'data/iau-wgsn/wgsn_designations.tsv',
  hip2: 'data/hipparcos/hip2_van_leeuwen.tsv',
  hipMainVmag: 'data/hipparcos/hip_main_vmag.tsv',
  gliese: 'data/gliese/gliese_v70a.tsv',
  mscSystems: 'data/msc/msc_systems.tsv',
  mscOrbits: 'data/msc/msc_orbits.tsv',
  mscComponents: 'data/msc/msc_components.tsv',
  sb9Main: 'data/sb9/sb9_main.tsv',
  sb9Orbits: 'data/sb9/sb9_orbits.tsv',
  sb9Alias: 'data/sb9/sb9_alias.tsv',
  tycho2Main: 'data/tycho2/tycho2_main.tsv',
  tycho2Suppl1: 'data/tycho2/tycho2_suppl1.tsv',
  wideBinaries: 'data/wide-binaries/wide_binaries.tsv',
  astrometryRequest: 'data/gaia/gaia_astrometry_source_id_request.tsv',
  multiples: 'data/binaries/multiples.tsv',
  gaiaHipXmatch: 'data/gaia/gaia_dr3_hip_xmatch.tsv',
  gaiaTycXmatch: 'data/gaia/gaia_dr3_tyc_xmatch.tsv',
  gaiaNssTwoBody: 'data/gaia/gaia_dr3_nss_two_body.tsv',
  gaiaVariCepheid: 'data/gaia/gaia_dr3_vari_cepheid.tsv',
  gaiaVariRrlyrae: 'data/gaia/gaia_dr3_vari_rrlyrae.tsv',
  gaiaVariSummary: 'data/gaia/gaia_dr3_vari_summary.tsv',
  gaiaVariSummaryAsked: 'data/gaia/gaia_dr3_vari_summary.asked.tsv',
  gaiaVariEclipsingBinary: 'data/gaia/gaia_dr3_vari_eclipsing_binary.tsv',
  gaiaVariLongPeriodVariable: 'data/gaia/gaia_dr3_vari_long_period_variable.tsv',
  gaiaVariMsOscillator: 'data/gaia/gaia_dr3_vari_ms_oscillator.tsv',
  gaiaVariRotationModulation: 'data/gaia/gaia_dr3_vari_rotation_modulation.tsv',
  gaiaAstrometry: 'data/gaia/gaia_dr3_astrometry.tsv',
  gaiaAstrometryAsked: 'data/gaia/gaia_dr3_astrometry.asked.tsv',
  gaiaGspc: 'data/gaia/gaia_dr3_gspc.tsv',
  gaiaGspcAsked: 'data/gaia/gaia_dr3_gspc.asked.tsv',
  gaiaDr2NeighbourhoodRequest: 'data/gaia/gaia_dr2_neighbourhood_request.tsv',
  gaiaDr2Neighbourhood: 'data/gaia/gaia_dr2_neighbourhood.tsv',
  gaiaMagnitudePull: 'data/gaia/gaia_dr3_magnitude_pull.tsv',
  gaiaApsis: 'data/gaia/gaia_dr3_apsis.tsv',
  gaiaApsisAsked: 'data/gaia/gaia_dr3_apsis.asked.tsv',
  bailerJones: 'data/bailer-jones/bailer-jones-dr3.tsv',
  bailerJonesAsked: 'data/bailer-jones/bailer-jones-dr3.asked.tsv',
  simbadSourcedDistances: 'data/membership/simbad_sourced_distances.tsv',
  simbadWdsXids: 'data/simbad/simbad_wds_xids.tsv',
  simbadWdsSptype: 'data/simbad/simbad_wds_sptype.tsv',
  simbadSample: 'data/simbad/simbad_sample.tsv',
  simbadValues: 'data/simbad/simbad_values.tsv',
  simbadSptype: 'data/simbad/simbad_sptype.tsv',
  simbadTycHd: 'data/simbad/simbad_tyc_hd.tsv',
  simbadIdents: 'data/simbad/simbad_idents.tsv',
  flamsteedRefusals: 'data/membership/flamsteed-refusals.tsv',
  errata: 'data/errata/errata.tsv',
  reasonCodes: 'data/lineage/reason-codes.tsv',
  vaidmanSupergiants: 'data/distance-validation/vaidman-2025-supergiants.tsv',
} as const;

export const MANUAL_STAMP_FOLDER = 'data/stamps';

export const CATALOG_PARTITION = 'catalog';
/** One per sibling artifact; `/scripts/sid/sibling-artifacts-pure.ts` must name each. */
export const CLOUD_PARTITION = 'cloud';
export const LOCAL_GROUP_PARTITION = 'lg';
export const SIBLING_PARTITIONS = [CLOUD_PARTITION, LOCAL_GROUP_PARTITION] as const;

export type SiblingPartition = (typeof SIBLING_PARTITIONS)[number];
export type RegistryPartition = typeof CATALOG_PARTITION | SiblingPartition;

export const REGISTRY_PARTITIONS: readonly RegistryPartition[] = [CATALOG_PARTITION, ...SIBLING_PARTITIONS];

export interface RegistryFileSet {
  ledger: string;
  events: string;
  head: string;
}

export type RegistryKey<P extends RegistryPartition> = `sid.${P}.${keyof RegistryFileSet}`;

/** The emitArtifacts keys a partition's three files land under. */
export function registryKeys<P extends RegistryPartition>(partition: P): { [F in keyof RegistryFileSet]: `sid.${P}.${F}` } {
  return { ledger: `sid.${partition}.ledger`, events: `sid.${partition}.events`, head: `sid.${partition}.head` };
}

export function registryPaths(partition: RegistryPartition): RegistryFileSet {
  const suffix = partition === CATALOG_PARTITION ? '' : `-${partition}`;
  return {
    ledger: `data/sid/ledger${suffix}.tsv`,
    events: `data/sid/events${suffix}.tsv`,
    head: `data/sid/ledger-head${suffix}.json`,
  };
}

export function registryFiles<P extends RegistryPartition>(partition: P): Record<RegistryKey<P>, string> {
  const paths = registryPaths(partition);
  const keys = registryKeys(partition);
  return { [keys.ledger]: paths.ledger, [keys.events]: paths.events, [keys.head]: paths.head } as Record<RegistryKey<P>, string>;
}
