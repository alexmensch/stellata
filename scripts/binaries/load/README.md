# Stage 1 — the reference catalogues, loaded

The TypeScript Stage 1 of the binaries pipeline: every reference catalogue
read through its declaration ([Declaring a source](../../util/sources/README.md#declaring-a-source)),
then the Stage 1 passes over them, returned as one frozen `ReferenceCatalogs`
for Stage 2 to resolve; `../build-binaries.ts` calls it. What each pass
decides, and why: [Sub-pair synthesis](#sub-pair-synthesis),
[Blank-components rescue](#blank-components-rescue), and the magnitude gate
under [What each tier decides](../resolve/README.md#what-each-tier-decides).

## Files in this area

```
scripts/binaries/load/
  reference-catalogs.ts        loadReferenceCatalogs (the reads) and
                               assembleReferenceCatalogs (the passes, pure),
                               ReferenceCatalogs, ROW_BANDS, stage1Counts.
  assemble.test.ts             The passes over fixtures: order, outcomes,
                               counts, bands.
  stage1-report-pure.ts        The build-log lines, read off the result.
  msc-pure.ts (+ test)         The MSC tables, the label → WDS token map,
                               the MscLookup (orbits with their
                               velocities, magnitudes, masses, types),
                               the MSC element checks
                               (period, t0, renderable), and which orbit
                               an `a_arcsec` is (mscSemimajorAxis).
  velocity-amplitudes-pure.ts  VelocityAmplitudes, a double-lined orbit's K1
                               and K2, as Gaia and the MSC both state them.
  msc-source.ts                MSC_ORBITS with its velocity corrections
                               applied, MSC_COMPONENTS.
  msc-corrections-source.ts    MSC_ORBITS_CORRECTIONS, those corrections.
  msc-systems-source.ts        MSC_SYSTEMS, apart because build:catalog
                               reads it too.
  curated-pure.ts              Four of the hand-curated tables.
  curated-source.ts            ORB6_COMPONENT_OVERRIDES,
                               COMPONENT_SPTYPE_OVERRIDES,
                               OPTICAL_PAIR_REJECTIONS (Stage 5's
                               curated tier, carried through).
  astrometry-exclusions-source.ts
                               ASTROMETRY_EXCLUSIONS, apart because
                               build:catalog reads it too.
  gaia-pure.ts                 The curated astrometry exclusions and the NSS
                               orbit columns; NSS_SOLUTION_TYPES, one table naming
                               what each solution type's columns constrain,
                               which Stage 4 converts by, and its pick tier
                               (#gaia-nss-one-solution-per-source).
  simbad-pure.ts               SIMBAD's WDS cross-IDs, the sp_type pull, and
                               their join on simbad_oid.
  simbad-wds-sptype-source.ts  SIMBAD_WDS_SPTYPE.
  readers-pure.test.ts         The curated, Gaia, SIMBAD and MSC readers.
  indices-pure.ts (+ test)     IdentifierIndices, the CCDM index, and the
                               magnitude gate on the HIP cross-walk
                               (inside buildIndices);
                               sourceForHip, a HIP's Gaia source;
                               hipparcosReference, each double-star HIP's
                               reference letter beside its gated match and
                               the match's distance.
  manifest-stars-pure.ts       buildManifestIndex: each HIP's derived
    (+ test)                   source, every placed manifest star and each
                               record's TYC and GJ
                               (#the-manifest); WITHHELD_MANIFEST.
  subdivide-pure.ts (+ test)   The curated ORB6 letters, the ORB6 orphan
                               pairs, the MSC inner pairs; subResolutionPair,
                               the row every synthesized pair is, Stage 3's
                               NSS inner pairs included.
  blank-rescue-pure.ts         The blank-components rescue.
    (+ test)
  coincident/                  Two WDS entries naming one star, merged, and
                               the check on the rest. Own README.
  load-fixture.ts              Test-only row builders (the WDS and ORB6
                               ones are ../../wds/wds-fixture.ts).
```

The real-data case is the parent folder's `build-binaries.test.ts`.

## Where each input comes from

The MSC tables and their corrections, the curated tables and SIMBAD's
per-component types are declared here. The WDS summary and ORB6 are
declared in [`../../wds/`](../../wds/README.md), which the SIMBAD WDS cross-ID
pull reads too, with the duplicate-row collapse and `measuredOffset`. The rest are files the catalogue build
reads too, read through **its** declaration, never a second one: HIP↔CCDM (`../../catalog/multiplicity/`), the
Hipparcos main slice (`../../catalog/photometry/`: the printed V the
magnitude gate weighs, and the reference letters), HIP2,
the Gaia astrometry pull and the NSS table (`../../catalog/sources/`), the two Gaia best-neighbour walks
(`../../catalog/parse/`), GCVS, for the stars their own dust dims
and the pulsating ones (`indices.gcvsLights`, `../../catalog/parse/gcvs/`), SIMBAD's WDS cross-IDs
(`../../catalog/membership/binding/`), the three the manifest's
positions take: the membership manifest itself, the Gaia magnitude pull and
Tycho-2, and the three behind `indices.values`: V/70A, CNS5 and the SIMBAD values pull
([The manifest](#the-manifest)). Where the two builds want different
columns of one file, the declaration returns a column table and each reader
keeps its own parse ([Reading a table](../../util/tsv/README.md#reading-a-table)).

## The order of the passes

`assembleReferenceCatalogs` runs them in this order, because each reads the
one before:

1. Collapse duplicate WDS rows; stamp the curated ORB6 letters.
2. Synthesize the ORB6 orphan pairs, from the curated ORB6.
3. Merge the WDS entries curated as one star, and move SIMBAD's objects to
   the letters kept ([The merge](coincident/README.md#the-merge)).
4. Drop the curated astrometry exclusions; place the manifest's stars; the
   indices are built from the manifest's HIP → source map and the HIP
   cross-walk, less what the magnitude gate refuses. Every
   kept Gaia row enters `srcToAstrometry` calibrated
   ([Gaia DR3 parallax calibration](/scripts/catalog/distance/gaia-calibration/README.md)):
   `readCalibratedAstrometry` corrects it as it is read, so its
   `parallaxMas` and `parallaxErrorMas` are the corrected pair, the
   published one kept on `parallaxCalibration`.
5. Rescue blank-components rows, over the WDS rows and the orphans (an orphan's
   donor row is not rescued), and align blank ORB6 rows to AB.
6. Synthesize the MSC inner pairs, which see the rescued AB rows.

`pairs` is the WDS rows, then the orphans, then the MSC inner pairs — the
list Stage 2 walks. Each carries its founding rows as `origin`
([the WDS readers](../../wds/README.md#files-in-this-area)), a key's whole
group: an orphan's ORB6 key as printed, an MSC pair's first orbit row's
`wds_id/syst`.

## How the readers read

The cell rules are the one reader's
([Reading a table](../../util/tsv/README.md#reading-a-table)): a missing
column throws, an empty cell is absent, and a non-empty cell that does not
parse throws, naming file, line and column. The fixed-width WDS and ORB6
fields read the same way, plus their own sentinels
([How the readers read](../../wds/README.md#how-the-readers-read)). A row that is a rejected archive record or carries no key is
skipped: a Gaia astrometry row with no position or epoch, a SIMBAD cross-ID with no
wds_id, component or oid. A curated row missing a cell it exists to state
throws ([Cell corrections](../../util/tsv/README.md#cell-corrections)).

Each of these stops the build: a Gaia source_id that is not bare digits as
written, padded or zero-led, which would otherwise miss its join; an `=====`
rule in HIP↔CCDM, read as a format change
(`../../catalog/multiplicity/vizier-rule-pure.ts`); a HIP value on two HIP2
rows, 0 included, since which was meant is not the reader's to guess. Skipped instead:
HIP↔CCDM's dash rule line, and a HIP2 row with `hip <= 0` or no position;
HIP2's row band counts the positioned stars that remain.

## The manifest

Stage 2 reads the membership manifest
([The membership manifest](/scripts/catalog/membership/README.md)) twice:
each HIP's `gaia_source_id`, already derived and gate-passed
(`hipToManifestGaia`, the `manifest_hip` tier), and every record, both
terms, as a star the position tier matches (`manifestStars`,
[What each tier decides](../resolve/README.md#what-each-tier-decides)).
`buildManifestIndex` places each record through the record build's own
`resolveDirection` (`/scripts/catalog/distance/`) over Gaia's astrometry,
Hipparcos-2 and Tycho-2, then advances it to the WDS epoch on the motion
the star ships with
([One motion per star](/scripts/catalog/distance/README.md#one-motion-per-star));
one no catalogue states a motion for is held where it was measured
(`placedBy`). A record none of the three places is no star. No component
has a companion before Stage 2 binds it, so
[the close-companion gate](/scripts/catalog/distance/README.md#the-close-companion-gate)
never fires here and Gaia's place stands. The Gaia
map is the post-exclusion pull with the magnitude term's rows added where
the pull holds none (`readCalibratedAstrometry`, its keep-set the
`term=magnitude` sources of the same one read of the manifest), the record
build's same two files, so Stage 3 routes a source the term admitted. A HIP
or a Gaia source on two records stops the build.

<a id="the-motion-of-a-motionless-source"></a>**A Gaia source with no motion of
its own is matched on its star's** (`motionlessSources`): the motion
`buildManifestIndex` settled for the record that binds it, on that record's own
identifiers. A source no record binds takes the HIP Gaia cross-walks to it,
unless a record carries that HIP: then the HIP is another star's. The star-to-letter assignment and the binding audit then read
every source through `sourcePosition` (`../resolve/identifier-position-pure.ts`).
`motionless_sources_*` counts them by the catalogue that supplied the motion,
and those held where Gaia measured them.

Stage 3 reads it a third time: each record's TYC and GJ, keyed on its source
and on its HIP (`manifestDesignations`), which the designation-keyed tiers
look up in the tables `indices.values` bundles: Tycho-2, CNS5, V/70A and the
SIMBAD values pull
([The order is the catalogue's](../astrometry/README.md#the-order-is-the-catalogues)).
What the photometry and spectral cascades read is loaded later
([The light tables](../components/README.md#the-light-tables)).

Stage 6 reads it a fourth time, each record's HD (`manifestHds`): by its
Gaia source, and by its HIP only where it binds no source
([The HD](../components/README.md#the-hd)).

`build:astrometry-request` runs Stages 1–2 with the manifest withheld
(`WITHHELD_MANIFEST`): a step may not read the manifest
([Loops through committed files](/scripts/pipeline/README.md#loops-through-committed-files)),
so its two tiers bind nothing there, `indices.values`' designation-keyed
tables are not read and the magnitude
term's rows are not added. Every source they bind is a manifest `gaia_source_id`, covered by
the request or the magnitude pull, which `../build-binaries.test.ts`
measures.

## Gaia NSS: one solution per source

Gaia DR3 publishes several two-body solutions for some sources, and the
stages read one orbit per source. `parseNssOrbits` (`gaia-pure.ts`) keeps
the best by `nss_solution_type`'s tier (`NSS_PICK_TIERS`, one per type in
`NSS_SOLUTION_TYPES`):

1. astrometric — `Orbital`, `OrbitalAlternative*`, `OrbitalTargetedSearch*`,
   `AstroSpectroSB1`, the solutions that fix the orbit's orientation;
2. double-lined — `SB2`, `SB2C`, `EclipsingSpectro`;
3. single-lined — `SB1`, `SB1C`;
4. eclipse only — `EclipsingBinary`.

Within a tier the greater `significance` wins. File order never decides:
every pair of a source's solutions is compared, and a pair the rule cannot
order — equal or missing significance within a tier, or a type the table
does not name — stops the build at the line, as does a row with no type. A
lone solution of an unnamed type is read, and Stage 4 converts it to
nothing ([Conventions](../orbits/README.md#conventions-the-outputs-rest-on)).
`../build-binaries.test.ts` reverses every source's rows and holds
`multiples.tsv` byte for byte.
The picked row's `origin` still cites every solution the file holds for the
source, since its `gaia-dr3-nss:` key names them all.

## Checks and counts

`checks` are the row-band checks (`ROW_BANDS`, the pull runtime's
`bandCheck`), which the shell hands to `emitArtifacts` once it writes
multiples.tsv, so a truncated input fails before any write. An ORB6 row whose
grade cell is not a digit reads as grade 5 (outcome `fallback`).

Each pass returns one outcome per row it weighed — duplicate collapse, the one-star merge, ORB6
grades, curated ORB6 letters, astrometry exclusions, the rescue, MSC synthesis
— and every count, in `stage1Counts` and in the build log, folds from those
through the one tally helper ([The tally](../../util/counts/README.md#the-tally));
no pass returns a bare number. The duplicate collapse and the rescue return
each outcome as a decision carrying its row (a donor also names the orphans it
donated to), which the `pairs` lineage stage writes
([Pairs lineage](../README.md#pairs-lineage)).
`stage1Counts` names the count-snapshot keys this stage's code produces. The
snapshot's `wds_pairs_total` is not one of them: Stage 3 appends its NSS
inner pairs to the same list, so its `stage3Counts` returns the total
([Counts](../astrometry/README.md#counts)).

## Sub-pair synthesis

Some orbits have no WDS pair row to live on — every downstream stage
walks WDS pairs, so those orbits were unreachable. Four passes at
four points in the pipeline:

- **ORB6 component overrides (Stage 1).**
  `data/binaries/orb6_component_overrides.tsv` stamps curated WDS
  component letters onto ORB6 rows whose fixed-width components field
  is blank because the catalog names the pair only by its
  variable-star designation (YY Gem = Castor Ca,Cb). Keyed on
  `(wds_id, discoverer)`; curation wins over the parsed field.
- **ORB6 orphan pairs (pre-Stage-2).** One synthesized `WdsPair` per
  ORB6 `(wds_id, components)` key that names a clean sub-pair (both
  sides single-component tokens after WDS truncated-form expansion —
  the fixed-width misalignment garbage `"95"` / `"a,Ab"` is filtered)
  with no WDS row — ~<!-- count:build-binaries/synthesized_orb6_orphan_pairs -->33<!-- /count --> pairs, 64 Psc Aa,Ab and Castor Ca,Cb among
  them. A blank-components WDS row under the same `(wds_id,
  discoverer)` is the same physical pair and donates its ρ/θ/mags/
  date/notes; otherwise the pair is sub-resolution (ρ = 0.0, no
  photometry) and the precise coord falls back to ORB6's own
  coordinate prefix. The synthesized components then ride the normal
  Stage 2 cascade (orb6_hip fires for primaries — the ORB6 entry key
  matches by construction), and
  `seedSynthesizedComponentBindings` backstops what the cascade
  missed: an unresolved primary inherits the in-system parent-token
  component's binding (Ca ← C), an unresolved secondary inherits the
  pair primary's (the blend convention).
- **MSC inner pairs (pre-Stage-2, after the blank-components
  rescue).** One synthesized `WdsPair` per WDS-token-mapped MSC orbit
  whose pair WDS never enumerates — the spectroscopic subsystems ORB6
  and Gaia NSS both miss (AR Cas Aa,Ab; ν Sco Aa1,Aa2). Gates mirror
  the NSS pass: both sides clean single-component tokens, at least one
  renderable-element orbit row, the token pair absent from the
  system's existing pairs, and the pair anchored to the existing
  system (each token's parent present) — unanchored MSC-only systems
  are skipped rather than minting unreachable orphans. Synthesized
  pairs are sub-resolution (ρ = 0, `discoverer=MSC`) and ride the
  normal Stage 2 cascade + synthesized-binding seeds. Counted
  `synthesized_msc_inner_pairs` with per-gate skip counts in the
  build log.
- **Gaia-NSS inner pairs (post-Stage-3).** A component whose own
  source has an `nss_two_body_orbit` row while its pair partner is a
  DIFFERENT resolved source hosts an unresolved companion of its own
  — the orbit is interior to that component, not the pair's (Stage
  4's distinct-source gate stops the misattribution). One synthesized
  inner pair per `(wds_id, source_id)`, named one hierarchy level
  down from the deepest carrier token that has a deeper WDS convention
  (`A` → `Aa,Ab`, `Aa` → `Aa1,Aa2`; a compound `AB` never outranks
  `A`) — ~<!-- count:build-binaries/synthesized_nss_inner_pairs -->506<!-- /count --> pairs. Skipped when the carrier token has no
  deeper WDS convention (compound / digit-bearing), the child tokens
  already exist in the system, the NSS row is outside the
  detectability regime, or the elements can never render (missing
  P/T/e, or missing ω on a non-circular fit). Children inherit the
  carrier's identifiers and astrometry; the pair is sub-resolution by
  construction (ρ = 0.0, `discoverer=GNSS`).

Synthesized pairs then flow through Stages 4-7 like any WDS pair:
Stage 4 attaches the orbit through its normal routes, Stage 5 keeps
them (both-Gaia tier for blended children, orbit-on-file otherwise),
Stage 6 emits them with system-anchor positions, and
`build:catalog` nests them under their outer pair via the
component-letter hierarchy. Build counters:
`synthesized_orb6_orphan_pairs`, `synthesized_nss_inner_pairs`.

## Blank-components rescue

73% of WDS_SUMM rows leave the `components` field blank — WDS's
convention for a system with exactly one pair (implied `A,B`), NOT a
system-level duplicate. `splitComponents('')` returns `None`, so these
never decompose and were dropped end-to-end (Antares, with an ORB6
orbit, and Deneb both vanished). `rescueBlankComponents`
(`blank-rescue-pure.ts`, a Stage 1 pass) rewrites the
`components` field to `AB` in place for the high-confidence subset — a
blank row anchored by an ORB6 orbit for the same `wds_id` (Antares) or a
SIMBAD WDS xid for the system — and aligns a matching blank-components
ORB6 row to `AB` so the strict `(wds_id, components)` orbit lookup
reaches the rescued pair. The far larger position-anchored population
(primary merely position-matches a catalog star — mostly wide optical
doubles surviving only on the Stage 5 mag-gap backstop) is left out
([Blank-components tail](/docs/science-multiple-star-pipeline.md#blank-components-tail--full-ingest-deliberately-cut)). Rows already consumed as
ORB6-orphan donors are skipped; and because the implied `AB` pair is
identified by `wds_id` alone (`dedupWdsPairRows` keys on discoverer
and runs upstream, so it can't collapse two of them), at most one `AB`
row is promoted per system — a system any discoverer already enumerates
as `AB`, or that the pass already rescued, is skipped so nothing
double-emits. Counted `blank_components_rescued` in the Stage-7 snapshot;
each deferred row is a `pairs.blank-deferred` lineage row ([Pairs lineage](../README.md#pairs-lineage)).
