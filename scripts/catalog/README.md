# Catalog build

Single-star catalogue build pipeline: the membership manifest + GCVS + CCDM +
[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) + Gaia
Apsis + SIMBAD sp_type +
Stellarium → `public/catalog.bin.<i>` transport chunks +
`public/catalog-manifest.json` + `public/constellations.json` +
`public/search-index.json` + `public/constellation-boundaries.json` +
`public/system-membership.json`, plus the
build-only `build/catalog-row-index-map.json`, `build/catalog-pair-ends.json` and `build/own-distance-errors.tsv` ([What ships](../README.md#what-ships)).
Run via `pnpm run build:catalog`.

Membership is `data/membership/membership-manifest.tsv` less the [§ 6.1](/docs/catalog-driver.md#61-record-parity) parks,
and nothing else. A row
the walk defers to a companion ships as the companion promotion mints
([Per-row pipeline](parse/README.md#per-row-pipeline)). Classic
designations arrive already merged, so this build applies no label layer of its
own. Contract: `docs/catalog-driver.md`; term: `membership/README.md`. What may
set a limit in any rule here: [§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it).

This file owns the **orchestration** — which stage runs when, whose
mechanism is [Record phases](record/README.md#record-phases) — SID
allocation, and the Apsis surfacing. The on-disk contract the build writes — the record
layout, its codec, the chunk plan and the search-index wire entry — is
`/src/catalog-format/record/README.md`; the per-stage work is in the other subfolders.

## Subfolders

- `stages/` — the build's stages, one per phase of the record list, and the
  one emission they feed; `build-catalog.ts` only wires them.
- `record/` — the build's halves of the record contract: the record-order
  key and sort, the phase tag every order-sensitive pass takes
  ([Record phases](record/README.md#record-phases)), the `GAIA_APSIS` source
  and the curated-records source every cascade's curated tier reads. The on-disk contract itself is
  `/src/catalog-format/record/`.
- `astrometry-request/` — the Gaia 5p pull's source_id list: both binding
  gates' candidates (overlay and derivation), the binaries' Stage 2
  candidates and the review dispositions' kept ids. Input prep, off
  `build:catalog`.
- `parse/` — the per-row pipeline (`readStars`) and reference-catalogue
  parsers. Its `gcvs/` subfolder owns the
  variable-star parsing and the variability cross-match; `constellations/`
  owns the IAU-88 table, byte 34's positional membership and the
  Stellarium stick figures.
- `spectral/` — the seven-tier spectral resolver over SIMBAD `sp_type`, and
  the size lineage stage over the Stefan-Boltzmann radius chain; the MK
  parser and the chain itself are `/src/catalog-format/spectral/`. Imports the
  namespace ladder from `simbad/simbad-namespace-ladder-pure.ts`; nothing there imports back.
- `boundaries/` — `public/constellation-boundaries.json`: the IAU boundary
  arcs resampled and precessed to ICRS, the per-region label anchors, the
  resolved cell grid the runtime resolves membership against, and the
  magnitude-keyed fade-quantile table the chart-mode layer derives its
  fade window from.
- `companions/` — promotion of `data/binaries/multiples.tsv` secondaries
  into first-class catalog records. Its `record-index/` subfolder holds
  everything that addresses records *after* the apparent-V sort
  ([Record order](../../src/catalog-format/record/README.md#record-order)): the row-index
  sidecar, the renderable-companion wings bit, and the component-letter
  designations the display-name composer builds on; `relations/` decides
  which pairs are relations between two records, and each one's parent.
- `henry-draper/` — the Henry Draper catalogue as a typed source: what the
  catalogue that issued an HD number prints for it.
- `overlap/` — the overlap gate: which records `catalog.bin` draws inside
  one another, catalogue-wide.
- `naming/` — the IAU WGSN authority ladder end to end: ingest, the
  designation normalisers, the record-side join, and the one pure composer
  the build and the runtime both render display names with.
- `multiplicity/` — multiplicity status, geometric binary inference, the
  CCDM double-star cross-match with its optical-double suppression
  cascade, system distance coherence, and the `multiplicity` lineage stage.
- `system-membership/` — `public/system-membership.json`: those passes' and
  the pair resolution's evidence unioned into one tree per physical system,
  plus each record's companions with no record.
- `distance/` — direction resolution, space-motion velocity, build-time
  de-extinction, and the
  multi-layer distance-refinement override stack with its authoring
  discipline and post-build regression check. Its `radial-velocity/` and
  `pm-rescue/` subfolders own the velocity's two fall-back cascades.
- `photometry/` — the published Gaia broadband relations and the two
  cascades over them: Johnson V, and the B−V colour index.
- `classic-ids/` — the frozen-CDS overlay build
  (`pnpm run build:classic-ids` → `data/classic-ids/`) and the per-identifier
  label merge `build:membership` runs and writes the queue for. The record
  build takes only the designation-constellation cascade, over `readStars`.
- `flamsteed/` — which Flamsteed number a star carries: one rule over his
  own catalogue, the IAU list, IV/27A and SIMBAD, and the numbers it refuses.
- `errata/` — the register of errors in published catalogues, generated from
  every correction file (`pnpm run build:errata` → `data/errata/`), and the
  drafts of reports to their maintainers.
- `sources/` — the Gaia DR3 astrometry, HIP2 and Gaia NSS tables: each row
  schema with its parse and declaration, imported by every cascade that reads
  those rows.
- `simbad/` — the readers for the two per-source SIMBAD pulls the build joins
  on, and the identifier rule the TYC → HD witness settles: which of a close
  pair's two components a record's cells name.
- `membership/` — the membership term: the primaries-derived manifest
  (`pnpm run build:membership` → `data/membership/`), its parity gate and the
  [§ 6.1](/docs/catalog-driver.md#61-record-parity) ledgers. `parse/` reads it through `MEMBERSHIP_MANIFEST`, its codec.
- `primaries/` — the frozen tables membership is seeded from, loaded as one
  set, with their indexes and the designations each links to one star.
- `lineage/` — record lineage: every stage's per-record decision with its
  reason code and cited source rows, keyed on the record's origin source
  row; the trace command, the run-to-run diff, and the committed ledgers as
  views of it.
- `columns/` — the readers a bake that measures the built catalogue
  imports, and the column projection it records.
- `validate/` — the Tier-A/B validation harness, `verify-catalog`, the
  SIMBAD-sample cross-check, and the frozen regression corpora.

## Files in this area

```
scripts/catalog/
  build-catalog.ts (+ test)       The wiring: each stage in phase order,
                                  handed only what the last left it
                                  (stages/README.md#heap), then one
                                  emitArtifacts of everything they built —
                                  the chunked binary, manifests, both
                                  committed ledgers, the SID registry and
                                  every stage's lineage — once the two
                                  snapshot checks, the lineage size limits and
                                  the lineage invariants
                                  (lineage/invariants/README.md) pass.
                                  Runs under the CI heap cap
                                  (../util/heap-budget/README.md). A failed
                                  allocation throws before anything is
                                  staged ([SID allocation](#sid-allocation)).
                                  The test is the wiring ratchet
                                  (stages/README.md#the-wiring-ratchet).
  catalog-inputs.test.ts          Pins stepInputPaths('build:catalog')
                                  (../util/step-inputs.ts) — every file the
                                  build reads, which its content-hash stamp
                                  keys: the import closure and every declared
                                  source, artifact and snapshot that
                                  closure reads, less the build's own
                                  outputs.
  catalog-outputs.ts (+ test)     CATALOG_OUTPUTS — every file the build
                                  writes, as its emitArtifacts declaration
                                  (../util/README.md): the public/ sidecars
                                  (system-membership.json among them),
                                  the row-index map, the two committed
                                  ledgers, the catalogue's SID registry
                                  partition (registryFiles), the files of
                                  CATALOG_LINEAGE, the one list of its
                                  lineage stages
                                  (stagesOutputFiles), and
                                  the transport chunks and the lineage
                                  baseline and diff as families, the last
                                  two unstamped. Side-effect free, so a reader can
                                  import the declaration without running
                                  the build. A reader of a built catalogue
                                  file places its name itself
                                  (publicFile over PUBLIC_FILES or
                                  CATALOG_MANIFEST_FILENAME, the row-index
                                  map's BUILD_FILES name), so its closure
                                  never reaches this declaration.
  cascade-result.ts               `CascadeResult`, the one shape every
                                  per-field cascade returns: the tier that
                                  answered with its value and the source
                                  rows it rests on (`evidence`), or `none`,
                                  and on both the candidates it refused,
                                  each a `CascadeRefusal` (tier + coded
                                  reason, the tier checked against the
                                  cascade's own, + the row it read) — what
                                  the stage lineage projects. `CitedValue`:
                                  a value with the row it was read from.
  cited-proper-motion.ts (+ test) `CitedProperMotion` and `CitedParallax`,
  cited-parallax.ts               with their only constructors: a value is
                                  admitted only with the bibcode that sourced
                                  it, so an uncited one is unrepresentable.
                                  `MeasuredParallax`, the value + error pair
                                  every parallax source and the cascade's
                                  resolution share, lives beside it with
                                  `parallaxSignalToNoise`.
  tycho2-source.ts                TYCHO2: main and supplement 1 as one
                                  declared source (../util/sources/).
  tycho2-parse.ts (+ test)        data/tycho2/ indexed on the full TYC, the
                                  main table winning a shared one: every
                                  entry's mean and observed positions, which
                                  measured-position/ chooses between. Feeds the
                                  direction, PM-rescue, V and ci cascades and
                                  membership/positional-witness/.
  tycho2-cover-pure.ts (+ test)   tycho2Cover: every manifest TYC has a row
                                  in data/tycho2/, or its pair's entry does.
  tycho2-fixture.ts               Test-only Tycho2Row builder: suites in
                                  distance/, parse/ and membership/
                                  build these rows, and a field added to the
                                  interface lands here once.
  gliese-source.ts                GLIESE, V/70A's declaration.
  gliese-parse-pure.ts            data/gliese/ keyed on the bare Gliese
    (+ test)
                                  number + component, so the catalogue's four
                                  name prefixes and a record's `gl` cell meet
                                  (data/gliese/README.md). Bottom tier of the
                                  V cascade, trigonometric tier of parallax;
                                  its B1950 astrometry feeds
                                  membership/positional-witness/.
  gliese-astrometry-pure.ts       V/70A's B1950 position carried by its
    (+ test)                      own motion to an epoch and precessed to
                                  J2000 (v70aPositionAt), and the same
                                  with the motion rotated into J2000
                                  (v70aJ2000At). FK4 → FK5 terms left out:
                                  membership/positional-witness/README.md#the-two-witnesses.
  gliese-fixture.ts               Test-only V/70A table text, its header
                                  written once for the primaries/
                                  and membership/ suites, and the GlieseRow
                                  builder distance/ and parse/ suites use;
                                  Gl 863.1 A (GL_863_1_A) for the V/70A
                                  astrometry and binaries Gliese-route suites.
  catalog-lookup.ts (+ test)      Reads a built catalog back (loadCatalog) — the
                                  shared reader for verify-catalog, the frozen
                                  corpora, validate-simbad-sample, trace.
                                  A `name:` record ref resolves through the
                                  name table AND the composed display labels,
                                  so a corpus row may name a star by the
                                  designation it displays (`naming/README.md`).
                                  That match is exact and refuses a name
                                  two records answer to (`54 Leo`, a HIP
                                  primary and a Gaia-only companion);
                                  `nameTable` hands
                                  trace the same table for its folded one
                                  (lineage/trace/README.md).
  build-catalog-expected-json.ts  BUILD_CATALOG_COUNTS, the count snapshot's
                                  declaration
                                  (../util/sources/README.md#a-snapshot).
  build-counts.ts (+ test)        The build's count snapshot,
                                  build-catalog-expected.json, which
                                  committedBuildCounts reads back for
                                  every consumer of the pinned figures.
                                  The file is staged
                                  (../util/counts/README.md#the-staged-snapshot):
                                  BuildCounts is every stage's count block,
                                  typed and owned by the stage that tallies
                                  it; CATALOG_COUNT_STAGES is the stage
                                  order, pinned to LINEAGE_STAGES'. The
                                  comparator is ../util/counts/'s.
```

## SID allocation

Each record's `sid` (byte 80) is its Stellata ID, and this build is the
step that allocates it ([§ 4.4](/docs/sid.md#44-allocation)). After the record sort and before the
display names (which key on SIDs), `catalogSidObjects`
(`scripts/sid/catalog-objects.ts`) builds every record's designation set
with `starDesignations` and appends the sol and shell lists; `allocate`
(`scripts/sid/allocate-pure.ts`) resolves each against the committed
ledger, mints what is new — past the highest SID in any registry partition,
the clouds' and Local Group's included — under the code of the lineage decision that
admitted it, and settles every SID no record keeps by its upstream
decision ([SID events](../sid/README.md#sid-events)). Membership's lineage
comes from the last `build:membership` and pairs' from the last
`build:binaries` (`build/lineage/`, declared in
`lineage/stage-lineage-source.ts`, so this build keys on them);
placement's and promotion's from this run.

New ledger rows and events land in the catalogue's partition with the rest
of the outputs (`registryTexts`), and allocation's lineage beside the other stages';
its fold over its row codes is the count snapshot's `allocation` stage. A
build that mints or settles any SID counts those changes; the next build,
reading the ledger it wrote, counts none. Run `pnpm run build:catalog
--update-snapshots` a second time before committing, or CI's rebuild differs. A
failed allocation — an orphan no decision explains, a new record no stage
admits — throws before anything is staged, so nothing lands.
`scripts/sid/README.md` carries the review side.

The runtime reader (`catalog-loader.ts`) decodes the column into
`Catalog.sid`, the star domain of the runtime SID resolver
(`src/client/util/sid-resolver/README.md`); the Node reader
(`catalog-lookup.ts`) decodes it into `CatalogRecord.sid`, which is how
`naming/built-labels.ts` joins a record to its lineage rows.

## Gaia DR3 Apsis surfacing

`loadReadStarsInputs` (`parse/read-stars-inputs.ts`) loads `data/gaia/gaia_dr3_apsis.tsv`
through `GAIA_APSIS` (`record/gaia-apsis-source.ts`) into a `Map<source_id, ApsisRow>`, and
`encodeCatalog` (`record/encode-catalog-pure.ts`) writes
seven `float32` Apsis fields per record into the v6 binary (offsets
52–79; see [Binary catalog format](../../src/catalog-format/record/README.md#binary-catalog-format-publiccatalogbini--manifest) above). Coverage: 98.7% of records
match an Apsis row (<!-- count:build-catalog/apsisMatched -->968,381<!-- /count --> of <!-- count:build-catalog/recordCount -->980,862<!-- /count -->); 88.3% of the catalogue has a
non-null Teff in either gspphot or gspspec. The remaining ~12%
(typically faint Tycho-only stars without high-S/N BP/RP photometry,
plus hot O/B stars where gspphot doesn't converge) are written as
`NaN` (the `NO_APSIS` sentinel). A dust-dimmed star's published Teff is
written in gspphot's slot, its other six blank
([`teff_k`](/data/dust-dimmed/README.md#what-each-quantity-is)).

The seven floats are surfaced directly to the runtime via
`catalog-loader.ts`'s per-array views, one per column named above.
Consumers test absence with `Number.isNaN(arr[i])`. Today's downstream
consumers:

- **Per-star colour routing.** The shader is two-tier —
  `iTeffApsis > 0 ? Ballesteros(iTeffApsis) : iCi` — so `bestApsisTeff`
  (`star-color-routing-pure.ts`) writes the best Apsis Teff to the
  `iTeffApsis` attribute, and the lower tiers are baked into `iCi` at
  build: a measured B−V from `photometry/`'s three-tier cascade, or the
  intrinsic spectral-class colour `spectralClassCi`
  (`/src/catalog-format/spectral/physical-radius.ts`) derives when a no-Apsis star has no
  measured B−V but a parseable class (`brightness-colour.ci.spectral-derived`
  in the brightness-colour count block),
  else the solar fallback.
- **Spectral classification fall-through** — ESP-ELS's
  `spectraltype_esphs` enum is the tier above `SPECTRAL_UNKNOWN` in
  `spectral/README.md`'s resolver chain.
- **Per-record handles** for future Phase 5 consumers (geometric
  occlusion photometry's limb-darkening Teff dependence; mass-ratio
  refinement using direct `logg_gspphot` for giant / subgiant
  classification) — already loaded; no rebuild needed when those
  consumers come online.

Data refresh: `pnpm run refresh:gaia-apsis`. Science framing:
[Astrophysical parameters from Gaia DR3 Apsis](/docs/science-catalog-ingestion.md#astrophysical-parameters-from-gaia-dr3-apsis).
