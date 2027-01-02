# Catalogue cross-match — binary-system pipeline

`build:binaries`: how WDS pairs cross-match against ORB6 + the membership
manifest + CCDM + Hipparcos + HIP2 + Tycho-2 + Gaia (xmatches, NSS, 5p
astrometry, the magnitude pull) + SIMBAD WDS cross-IDs + SIMBAD
per-component spectra + Tokovinin's Multiple Star Catalog (MSC) +
[El-Badry 2021](/data/papers/index.md#elbadry2021)'s wide binaries to produce
`data/binaries/multiples.tsv`, and how `build:binaries-runtime` turns that
into `public/binaries.bin`. The science of *why* the choices are made (Gaia
DR3 parallax bias, NSS detectability regimes, HIP2 long-baseline
corrections) is in `SCIENCE.md` and its `docs/science-*.md` splits
(multiple-star pipeline, catalog ingestion); this folder is the engineering
side — layered strategies, numeric thresholds, provenance fields — with each
stage's in its own subfolder's README.

## When to read this

- You're refreshing external catalogues — Gaia DR4 landed, B-J republished posteriors, SIMBAD updated sp_type
  bibcodes. See [Refreshing data when DR4 lands](/scripts/refresh/README.md#refreshing-data-when-dr4-lands).
- You're adding a star to the Tier-A validation corpus
  (`scripts/catalog/validate/known-stars.tsv`).
- You're debugging why a specific star doesn't render at its expected
  position, distance, or spectral colour. Start at
  `scripts/catalog/validate/README.md` — the harness localises which
  stage produced the wrong value before you read any stage.
- You're extending the multi-star pipeline — adding a new astrometry
  route, a new physical-or-optical witness, or a new SIMBAD-anchored
  cross-ID side-file.
- You're setting a limit: [§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it) says what may set one.

## The stages

Seven stages, stage N consuming every earlier one — Stages 4 and 5 run
round by round with the system placement between them and Stage 6 — each a subfolder with its README carrying what its tiers decide and
why:

1. [`load/`](load/README.md) — every reference catalogue read, the
   magnitude gate, the blank-components rescue and the synthesized ORB6
   orphan and MSC inner pairs ([Sub-pair synthesis](load/README.md#sub-pair-synthesis)),
   and the one Gaia NSS solution kept per source ([Gaia NSS: one solution per source](load/README.md#gaia-nss-one-solution-per-source)).
2. [`resolve/`](resolve/README.md) — each WDS component bound to a Gaia DR3
   source and / or a HIP ([What each tier decides](resolve/README.md#what-each-tier-decides)),
   then the binding-integrity audit.
3. [`astrometry/`](astrometry/README.md) — each component's astrometry
   route, and the Gaia NSS inner pairs.
4. [`orbits/`](orbits/README.md) — each pair's orbit from ORB6, Gaia NSS or
   the MSC.
   [`placement/`](placement/README.md) — each system's distance, off the
   pairs Stage 5 keeps, read by Stages 4, 5 and 6.
5. [`optical/`](optical/README.md) — each pair physical or optical; the
   masses its escape-velocity gate reads are [`masses/`](masses/README.md).
6. [`multiples/`](multiples/README.md) — the `multiples.tsv` records
   ([What each column carries](multiples/README.md#what-each-column-carries)).
7. [`counts/`](counts/README.md) — the count snapshot that gates the
   write.

`multiples.tsv` and the counts are pinned exactly, so each
stage's README lists the choices its outputs rest on; changing one moves
rows and is a correctness change, never a refactor.

## Files in this area

```
scripts/binaries/
  build-binaries.ts (+ test)      build:binaries: runStages calls Stages
                                  1-6 in order, 3-6 reading SIMBAD under
                                  Stage 2's letters
                                  (resolve/README.md#simbads-letters);
                                  binariesDecisions cuts their results to
                                  what they decided (#heap). The test
                                  runs the stages over the committed
                                  inputs, holds the records to the
                                  committed multiples.tsv and Stage 7's
                                  counts to the count snapshot, byte for
                                  byte, and runs the spot-check
                                  (pnpm run test:spotcheck,
                                  resolve/README.md#the-spot-check).
  binaries-emission.ts            BinariesDecisions, and binariesEmission:
                                  multiples.tsv, the binding verdicts and
                                  the component-binding
                                  (resolve/README.md#binding-lineage),
                                  resolve (resolve/README.md#resolve-lineage),
                                  astrometry
                                  (astrometry/README.md#astrometry-lineage),
                                  orbits (orbits/README.md#orbits-lineage),
                                  system-placement
                                  (placement/README.md#system-placement-lineage),
                                  pairs (#pairs-lineage), anchors
                                  (multiples/README.md#anchors-lineage)
                                  and masses
                                  (multiples/README.md#masses-lineage)
                                  lineage stages, behind the row bands, the
                                  companions-at-one-place check
                                  (load/coincident/README.md#the-check) and
                                  Stage 7's count snapshot check.
  build-binaries-nss-tie-order    The stages again with each Gaia NSS
    .test.ts                      source's solutions reversed: multiples.tsv
                                  must not move. Its own file because two
                                  full runs in one worker exceed Node's
                                  4 GiB default heap.
  build-binaries-inputs-fixture   Test-only: BUILD_BINARIES_INPUTS, every
    .ts                           committed input a full run reads, which
                                  both suites skip without.
  binaries-outputs.ts             BINARIES_LINEAGE, the lineage stages it
                                  writes, and BINARIES_OUTPUTS, its
                                  declaration, derived from that list.
  pairs-lineage-pure.ts (+ test)  PAIRS_CODES and pairsLineageLines: every
                                  pair row the stages decide, as the pairs
                                  lineage stage (#pairs-lineage); pairsIdentity,
                                  the components a merge, rejection or
                                  missing distance removes;
                                  pairParams, which the orbits stage writes too.
  load/ resolve/ astrometry/      Stages 1-7, one folder each (#the-stages).
  orbits/ optical/ multiples/
  counts/
  placement/                      One distance per group of stars that
                                  belong together. Own README.
  components/                     What one component reads about itself:
                                  its spectral type and spect_via, its
                                  HD and its light. Own README.
  identifier-stars/               Whose star a component's Gaia source
                                  and HIP name. Own README.
  masses/                         A component's mass from its spectral
                                  type, each pair's total mass, which
                                  Stage 5 reads, and each orbit's mass
                                  ratio, which Stage 6 reads. Own README.
  touched-systems/                The systems a multiples.tsv change
                                  touches, for review. Own README.
  multiples-record-pure.ts        MultiplesRecord, the closed value sets
                                  and the properties a set's members
                                  carry (each orbit route's elements,
                                  regime and Stage 6 estimates),
                                  IdOrigin, and RoleFields, a row's role
                                  with its pair's catalogue. The stages
                                  import these from here, so a step that
                                  runs a stage without reading the file
                                  never reaches the codec
                                  (../pipeline/step-table/README.md).
  multiples-tsv.ts (+ test)       MULTIPLES_TSV: the codec for
                                  multiples.tsv — column roster,
                                  per-column decimal places,
                                  P and a positive and 0 ≤ e < 1, a
                                  comp and a WDS id on every row, so
                                  every row composes a synthetic key —
                                  and
                                  the parse every build reads. Its test
                                  round-trips the committed file byte for
                                  byte. Its rowKey cites a row by
                                  (system_id, comp) for lineage
                                  (../util/sources/README.md#sourcerowref).
  multiples-tsv-fixture.ts        Test-only: one multiples.tsv row as text
                                  from the cells a test names
                                  (multiplesLine, MULTIPLES_HEADER).
  component-tokens-pure.ts        WDS component-letter tokens:
    (+ test)                      wdsRootOf (a system_id's WDS id, the one
                                  spelling), composeSyntheticId (the synth-<wds>-<comp>
                                  key promotion mints and every resolver
                                  looks up; syntheticIdIn, the same from a
                                  WDS id; pairSyntheticIds, a pair's two
                                  sides'; rowSyntheticId, the one a
                                  multiples.tsv row composes, a pair's
                                  rows keyed as its sides are),
                                  canonicalCompLetter (WDS
                                  truncation re-anchored: Aa1,2 → Aa2 and
                                  Aa,b1 → Ab1),
                                  parentComponentToken, isComponentToken,
                                  and relatedHier / compoundContains — the
                                  test sameRelationAlias uses to tell one link
                                  named twice from two stars collapsed onto
                                  one record. Also pairComponentTokens (a
                                  `components` field split by ../wds/'s
                                  splitComponents, its secondary
                                  re-anchored), childComponentTokens,
                                  tokenLetters and subcomponentTopLetter
                                  (the root letter, where
                                  parentComponentToken is the immediate
                                  parent); compareAnchorRank and
                                  isMoreCanonicalAnchor, the order Stage 6
                                  and companion promotion rank a root's
                                  anchor letter by, and anchorRankStep,
                                  the step of that order two tokens first
                                  differ on. And the
                                  map keys, one branded
                                  type per key space so one cannot look up
                                  another's map: componentKey
                                  (wds_id, token), discovererKey
                                  (wds_id, discoverer), pairRowKey
                                  (wds_id, components field).
  sky-geometry-pure.ts (+ test)   The geometry the stages share:
                                  tangentOffset, unitChordSq / directionsWithin
                                  (a tolerance test without trig),
                                  predictSecondaryPosition (a WDS ρ, θ
                                  offset), and the WDS
                                  reference epoch. Proper motion
                                  propagates through
                                  /scripts/catalog/measured-position/,
                                  as the catalogue's does.
  python-float-pure.ts (+ test)   pySum, the compensated sum
                                  multiples.tsv rests on where JavaScript's
                                  left fold differs. Its sibling pyMod, `%`
                                  with the divisor's sign, is astro-core's
                                  (src/astro-core/angles.ts).
  epochs-pure.ts (+ test)         How ORB6 and the MSC's periastron
                                  epochs read as a JD: the MJD
                                  offset, the plausible window
                                  (isPlausibleT0Jd), yearElseTruncatedJd.
  build-log-pure.ts               count and countsListed: how a build-log
                                  line prints a number and a tally, for
                                  every stage's report; pairLabel
                                  (<wds_id><components>); and
                                  droppedPairSample, the capped sample of
                                  a gate's dropped pairs.
  multiples-row-key-pure.ts       MULTIPLES_ROW_KEY, that rowKey, for code
    (+ test)                      that cites a row without reading the file
                                  (promotion's origin keys), so it never
                                  reaches the codec; componentRowKey, one
                                  pair row's component as that key's text,
                                  the key the resolve and astrometry stages
                                  write, and parseComponentRowKey, its
                                  inverse.
  pairs-pure.ts (+ test)          The pair model: pairs joined from the
                                  rows (a system with a role missing or
                                  doubled, or no WDS id, throws; a companion's
                                  copy of another star's id left out), and
                                  primaryRows, the row each pair's elements
                                  are read off, which the writer takes. Its
                                  `source` is the catalogue that first listed
                                  the pair. Read by
                                  the catalogue's pair resolution
                                  (../catalog/companions/record-index/).
  pair-fixture.ts                 Test-only: one MultiplesPair from its
                                  system_id and the cells a test names.
  runtime/                        build:binaries-runtime: the binaries.bin
                                  writer and its golden test. Own README.
  build-binaries-expected.json    The count snapshot (per-strategy /
                                  per-tier counts), refreshed with
                                  --update-snapshots, staged by pipeline
                                  stage (../util/counts/count-stages-pure.ts),
                                  and its declaration,
                                  build-binaries-expected-json.ts
                                  (../util/sources/README.md#a-snapshot).
```

Inputs and outputs live in their own folders, each with its own README
this file does not restate: `data/wds/` (WDS summary / notes / refs +
ORB6 orbits, read through `../wds/`), `data/msc/` (MSC hierarchy / orbit /
component tables), `data/binaries/` (the `multiples.tsv` output and the curated
tables).

## Pipeline at a glance

Three build steps in order, with `data/binaries/multiples.tsv` and
`build/catalog-pair-ends.json` as hand-offs:

1. **Binary-system pipeline** (`build-binaries.ts`). Reads WDS + ORB6 +
   the membership manifest + CCDM + Hipparcos + HIP2 + Tycho-2 + Gaia
   (xmatches, NSS, 5p astrometry, the magnitude pull) + SIMBAD WDS
   cross-IDs + SIMBAD per-component spectra + the MSC + El-Badry 2021's
   wide binaries + the Bailer-Jones posteriors. Emits
   `data/binaries/multiples.tsv` — two rows per kept physical pair, plus
   standalone rows for SIMBAD-known WDS components the pair walk didn't
   reach — with the binding-integrity verdicts
   (`build/binding-integrity-verdicts.tsv`, a gitignored review surface),
   each component's Gaia and HIP binding provenance as the
   `component-binding` lineage stage
   (`build/lineage/component-binding.tsv.gz`), Stage 2's tiers, refusals and
   audit verdicts per component as the `resolve` stage
   (`build/lineage/resolve.tsv.gz`, [Resolve lineage](resolve/README.md#resolve-lineage)),
   Stage 3's route per component as the `astrometry` stage
   (`build/lineage/astrometry.tsv.gz`, [Astrometry lineage](astrometry/README.md#astrometry-lineage)),
   Stage 4's orbit source and passed-over candidates per pair as the `orbits`
   stage (`build/lineage/orbits.tsv.gz`, [Orbits lineage](orbits/README.md#orbits-lineage)),
   each system's distance as the `system-placement` stage
   (`build/lineage/system-placement.tsv.gz`, [System-placement lineage](placement/README.md#system-placement-lineage)),
   every pair row's fate as
   the `pairs` stage (`build/lineage/pairs.tsv.gz`, [Pairs lineage](#pairs-lineage)),
   Stage 6's anchor per system as the `anchors` stage
   (`build/lineage/anchors.tsv.gz`, [Anchors lineage](multiples/README.md#anchors-lineage))
   and its mass source per row as the `masses` stage
   (`build/lineage/masses.tsv.gz`, [Masses lineage](multiples/README.md#masses-lineage)).
   The Gaia ids Stage 2 weighs are not an output: `build:astrometry-request`
   runs Stages 1–2 itself and unions them into the one astrometry request
   (`../catalog/astrometry-request/`). Every output lands through `emitArtifacts`
   only once every check passes, so a drifted count writes nothing. `pnpm run build:binaries`.
2. **Single-star catalogue build** (`scripts/catalog/build-catalog.ts`).
   Reads the membership manifest + multiples.tsv + the SIMBAD sp_type / Gaia Apsis /
   [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) / Gaia
   HIP-xmatch side-files + Stellarium + GCVS + CCDM.
   Emits the chunked v9 `public/catalog.bin.<i>` + manifest,
   `constellations.json`, `search-index.json`, and
   `catalog-row-index-map.json` + `catalog-pair-ends.json`. `pnpm run build:catalog`.

   The seam that consumes this pipeline's output is companion promotion
   — it adds first-class catalog records for the secondary of every
   physical pair the membership manifest holds no record of, so the
   renderer / picker / hover / focus stack picks companions up with zero
   code change. Gates, identifier minting, placement, and the
   field-inheritance contract:
   [Companion promotion](/scripts/catalog/companions/README.md#companion-promotion).
3. **Runtime side artifact** (`runtime/build-runtime-binaries.ts`). Reads
   multiples.tsv + `build/catalog-pair-ends.json` and emits
   `public/binaries.bin` ([Runtime side artifact](runtime/README.md#runtime-side-artifact)).
   `pnpm run build:binaries-runtime`.

The Tier A validation harness
(`scripts/catalog/validate/known-stars.test.ts`) reads multiples.tsv
directly for per-component sanity checks (SIMBAD spectral type,
absmag-from-Δmag).

Build-time statistics for every step land in snapshot JSONs, each
gating the step's emission; `--update-snapshots` refreshes them.

## Heap

`main` is a chain of two stages
([A step is a chain of stages](../util/heap-budget/README.md#a-step-is-a-chain-of-stages)).
`BinariesDecisions` is all that crosses from the first to the second, and it
holds no reference table: of Stage 1's it carries the calibrated Gaia row of
each source a component binds (`boundGaiaRows`, for the astrometry lineage's
calibration rows) and the SIMBAD objects under a pair row's letter
(`resolveDecisions`), the fates of the WDS rows Stage 1 dropped, merged or left
blank, the stages' tallies and the checks. A lineage stage that needs another
table takes the rows it reads through `BinariesDecisions`, cut to the bound
components, never the table.

## Pairs lineage

`build:binaries` writes every pair row the stages decide as the `pairs`
lineage stage, after `system-placement` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-pairs-stage)), from
`pairs-lineage-pure.ts`. A pair founds no record, so its rows are keyed on
the rows that founded it, the pair's `origin`
([the WDS readers](../wds/README.md#files-in-this-area)), each a group key
([SourceRowRef](../util/sources/README.md#sourcerowref)): its WDS summary
key (`wds:<wds_id>/<discoverer>/<components>`, a blank row keeping its blank
components when rescued), an ORB6 orphan's ORB6 key (`orb6:`, the same
form, components as printed), an MSC inner pair's first orbit row's key
(`msc-orbits:<wds_id>/<syst>`) or a Gaia NSS inner pair's carrier source
(`gaia-dr3-nss:<source_id>`).

| Code | Written for |
| --- | --- |
| `pairs.duplicate-row` | a WDS row the duplicate collapse dropped; the kept row shares its key |
| `pairs.one-star` | a WDS row naming the star another entry names, merged into it, that entry's `multiples.tsv` row as evidence ([The merge](load/coincident/README.md#the-merge)); effect `merge` |
| `pairs.blank-deferred` / `-donor` / `-enumerated` | a blank-components row the rescue did not rescue ([Blank-components rescue](load/README.md#blank-components-rescue)); a donor cites the ORB6 orphans it donated to as evidence |
| `pairs.optical.<tag>` | every pair Stage 5 kept, one code per keeping `OPTICAL_VIA` tag, underscores as dashes |
| `pairs.rejected.<tier>` | every pair Stage 5 rejected, one code per rejecting tag less its `_rejected`; effect `retire` |
| `pairs.disagree.<decider>-over-<dissenter>` | a pair a strong Stage 5 witness decided against a lower one, beside its verdict row; `params` name every answer heard ([Disagreements](optical/README.md#disagreements)) |
| `pairs.unplaced` | a pair Stage 5 kept that Stage 6 could not place, beside its optical row; effect `park` |

A decomposed pair's `params` carry each side's letter and, where bound, its
Gaia source bare and its HIP as `hip:` — the forms trace matches a query on.
Every code but `pairs.one-star`, `pairs.rejected.*` and `pairs.unplaced` is an
outcome with no removal effect. A side of such a pair that no
`multiples.tsv` row composes (`pairSyntheticIds` / `rowSyntheticId`; the
secondary on its canonical letter) left the file because of that
decision, so the stage writes an identity row
(`pairs.identity.tsv.gz`, `pairsIdentity`) under the pair's key carrying
each such side's `synth:` key. SID allocation joins a ledger key that left
the build to that row: a merged entry's merges into the star that entry named,
a rejected pair's retires, and an unplaced pair's parks. An unplaced pair is
still two stars, with no distance this build stands behind, and a park outranks
a retire
([SID events](/scripts/sid/README.md#sid-events)). A side a kept pair still
ships stays promotion's to decide. Its counts fold into the snapshot's
`pairs` stage ([Composition, not counting](counts/README.md#composition-not-counting)).

`PAIRS_LINEAGE_BUDGET` pins 3.0 MB and 3 s, over both files: 166,720 rows
(2,475,290 bytes gzipped) and 17,789 identity rows (248,860 bytes), 2,724,150
bytes locally (2026-12-28), a pair with no distance carrying its components'
identity and a disagreement a row of its own. The 3 s is CI's: on
the "Catalogue, clouds & Local Group build" job the render phase alone runs
1.16–1.41 s against ~0.1 s locally, and the stage 1,885–2,311 ms across five
runs that rebuilt the binaries (2026-12-13, owner H1 on `stellata-hooj.62.6`).
