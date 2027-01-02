# pipeline-outputs — where the pipeline's own outputs land

The names a step's output declaration needs, for the files the pipeline
writes and the viewer never fetches. They live in this tree because the step
table imports every outputs module before anything runs, and an outputs
module may reach only this tree, `/src/astro-core/`,
`/src/catalogue-interface/`, `scripts/util/emit-artifacts`
and `scripts/util/paths` ([Load-time rules](/scripts/pipeline/step-table/README.md#load-time-rules)).
So a name is here, and the module that reads or writes the file — its codec,
its build — imports it from here; neither spells it.

Names are repo-relative. `declareOutputs` reads a relative path as
repo-relative, so an outputs module passes them as they are.

- `data-files.ts` — `DATA_FILES`, the committed `data/` files the
  step-table outputs modules declare: the membership manifest and its four
  ledgers, the Flamsteed refusal ledger, the parked and SIMBAD-sourced distance ledgers, SIMBAD's WDS
  component cross-IDs (which a pull writes and two sources read) and the
  WDS-keyed SIMBAD spectral types, the SIMBAD validation sample, value tier and manifest-keyed spectral types, SIMBAD's TYC → HD attributions and designation idents, the label-merge
  queue, the classic-ID overlay and its two gate queues, the two WGSN
  tables and the two WGSN files they are built from, the CDS pulls' tables
  (the four classic-designation cross indexes, Hipparcos' printed
  photometry and HIP2, Gliese, the Henry Draper catalogue, MSC's three, SB9's three, Tycho-2's two, El-Badry 2021's
  wide binaries),
  `build:binaries`' `multiples.tsv`, the Gaia astrometry request, the
  whole-table Gaia pulls' tables (HIP and TYC cross-matches, NSS two-body
  orbits, the two pulsator tables), the three request-scoped Gaia pulls' tables (astrometry, GSPC
  synthetic photometry and the DR2 neighbourhood), the three
  magnitude-sliced pulls' tables (the magnitude pull, Apsis and
  Bailer-Jones), the asked-id list beside each of astrometry, GSPC, Apsis and
  Bailer-Jones ([Asking only for new ids](/scripts/refresh/pull/README.md#asking-only-for-new-ids)), the generated
  reason-code list, and the Vaidman 2025 reference table the hand-run
  `build:vaidman-table` writes; and `MANUAL_STAMP_FOLDER`, where the manual
  steps' committed records live (`/scripts/pipeline/pipeline-tree.ts`). The Horizons fetchers' per-target families are spelled beside
  their own outputs modules. Each file's codec (a `defineArtifact` in
  `scripts/`) takes its `file` from here. Also the SID registry's
  partitions (`REGISTRY_PARTITIONS`: the catalogue's and one per sibling
  artifact, `SIBLING_PARTITIONS`, each named here — `CLOUD_PARTITION`,
  `LOCAL_GROUP_PARTITION` — so the clouds and Local Group outputs modules
  and `/scripts/sid/sibling-artifacts-pure.ts` share one spelling) and how each one's ledger, events and head
  files are named and keyed (`registryPaths`, `registryKeys`,
  `registryFiles`), all typed by `RegistryPartition`, so naming a partition
  no step allocates fails typecheck. Which namespaces each partition owns is
  `/scripts/sid/registry-partitions-pure.ts`'s.
  It is the one production module that spells a `data/` path:
  `tests/source-declarations.test.ts`'s `DATA_PATH_SPELLERS` names it, and
  pins it as the list's only production entry.
- `build-files.ts` — `BUILD_FILES`, the build-only hand-offs under
  `build/` a declaration and its readers both name: the catalogue's
  row-index map, pair ends and own distance errors, and the binaries binding
  audit's verdicts.
- `lineage-files.ts` — the lineage layout under a build folder
  (`lineage/`, `lineage.previous/`, `lineage-diff/`; `LINEAGE_REPO_LAYOUT`
  is the checkout's own), each stage's spec (`BINDING_LINEAGE`, `RESOLVE_LINEAGE`, `ASTROMETRY_LINEAGE`, `ORBITS_LINEAGE`, `SYSTEM_PLACEMENT_LINEAGE`, `PAIRS_LINEAGE`, `ANCHORS_LINEAGE`, `MASSES_LINEAGE`, `CLASSIC_IDS_LINEAGE`, `MEMBERSHIP_LINEAGE`,
  `PLACEMENT_LINEAGE`, `BRIGHTNESS_COLOUR_LINEAGE`, `SIZE_LINEAGE`, `COHERENCE_LINEAGE`, `PROMOTION_LINEAGE`, `OVERLAP_LINEAGE`, `MULTIPLICITY_LINEAGE`,
  `ALLOCATION_LINEAGE`, `NAMING_LINEAGE`, `RUNTIME_PAIRS_LINEAGE`, and the
  sibling builds' `CLOUDS_ALLOCATION_LINEAGE` and
  `LOCAL_GROUP_ALLOCATION_LINEAGE` from `siblingAllocationLineage`: the stage
  name and its file stems), the file names and paths (`stageHeaderFile`, a
  stage header's, which `identity:diff` also reads), and `stageOutputFiles` /
  `stageFamilies`, a stage's files as output declarations, with
  `stagesOutputFiles` for a list of stages, typed so a build that writes the
  list's emissions fails to compile when one is left out. Each stage's codes
  stay with its stage module; the absolute layout the readers and writers use
  is `/scripts/catalog/lineage/storage/lineage-layout-pure.ts`'s. The contract is
  [Run-to-run diff](/scripts/catalog/lineage/README.md#run-to-run-diff).
