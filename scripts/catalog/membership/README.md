# The membership manifest — the primaries-derived membership term

`data/membership/membership-manifest.tsv` is one row per record the frozen
primaries admit: one per row of the inherited spine's roster
(<!-- count:inherited-spine/rows -->313,257<!-- /count -->, less the one that folds), seeded from the primaries' own links
([Seeding](seeding/README.md)), plus the records the primaries name
that AT-HYG's subset never carried, and the V <= 11 magnitude term on top
(`magnitude-term/README.md`); the
count snapshot holds each part as its admission codes
([Membership lineage](#membership-lineage)). **`readStars` walks it, and
membership is exactly these rows less the [§ 6.1](/docs/catalog-driver.md#61-record-parity) parks**
([Per-row pipeline](../parse/README.md#per-row-pipeline)). It is the artifact that retires
`data/athyg/inherited-spine.tsv` as the build's input; the contract is
[§ 3.1](/docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries), the measurement behind it
[The primaries audit](../spine/README.md#the-primaries-audit).

The manifest is a **pure function of committed inputs**, so unlike the spine it
takes the ordinary regenerate-and-diff gate: CI runs `pnpm run build:membership`
and fails on any diff under `data/membership/`.

## Files in this area

```
scripts/catalog/membership/
  membership-manifest-tsv.ts      MEMBERSHIP_MANIFEST, the manifest's codec:
                                  the columns, the term set, and
                                  ManifestRecord — typed ids, alias lists,
                                  binding and term checked against their
                                  sets — and isSolRecord. manifestRecord
                                  is the file decoder's constructor;
                                  labelledManifestRecord and
                                  magnitudeManifestRecord are the generator's,
                                  which meets cells only through encode.
                                  Leaf: readers import it, not the generator
                                  module.
  additions-ledger-tsv.ts         The six ledgers' codecs, one leaf each:
  binding-review-tsv.ts           header check, decode and sort order. The
  flamsteed-refusals-tsv.ts       refusal ledger's rows are ../simbad/'s
  label-drops-tsv.ts              (../simbad/README.md#the-refused-numbers).
  merge-divergence-tsv.ts
  pair-review-tsv.ts
  ledger-rows-pure.ts             Their columns, row types and closed sets,
                                  apart from the codecs so the row-assembly
                                  rules reach no ledger file. The review
                                  queue's carries the key a disposition joins
                                  on; the additions ledger's, the
                                  /docs/catalog-driver.md#61-record-parity reason codes. Also the
                                  own-candidate reasons and the manifest's
                                  binding classes, which the generator and
                                  its lineage both read, so lineage reaches
                                  no manifest declaration.
  origin-keys.ts                  ORIGIN_KEYS: each record's origin key,
                                  built from the declarations it is founded
                                  on; the build and the unit suite share it.
                                  Its interface, OriginKeys, is the lineage
                                  module's, so no phase reaches a declaration.
  membership-lineage-pure.ts      This stage's lineage: reason codes, the
    (+ test)                      outcome union and its serialiser, the
                                  six ledgers as views of it
                                  (#membership-lineage), its count blocks'
                                  types, membershipTotals and the build
                                  log's summary, and the change
                                  report's multiples join, which reads the
                                  baseline's identity file only for a key
                                  the build lacks and the multiples.tsv
                                  components off the baseline's
                                  component-binding lineage stage, never
                                  multiples.tsv itself
                                  (/scripts/pipeline/README.md#loops-through-committed-files).
  membership-manifest-pure.ts     decideMembership: wiring only. Checks the pair
    (+ test)                      dispositions' witnesses, then runs each phase
                                  in order — seeding, binding/spine-settle,
                                  the spine side, the folds,
                                  additions/admission, the comparison with the
                                  spine, the magnitude rows — and joins their
                                  rows and outcomes.
                                  membershipRecords writes those up as the
                                  sorted rows, lineage, identity and
                                  ledgers (#heap). The test covers every
                                  phase through both. Pure.
  spine-side-pure.ts              The spine side: the label merge on the
                                  settled bindings, the unattested Flamsteed
                                  numbers dropped, one manifest row per seeded
                                  row, the label flips' outcomes. Pure.
  spine-match-pure.ts             matchSpineToManifest, the parity gate's
                                  spine ↔ manifest matcher, and withSpineDiffs,
                                  the spine rows with what their records ship.
                                  Pure.
  retired-merge-codes.ts          The lineage codes of the retired merge
                                  derivation, kept declared.
  sibling-rendered-source.ts      SIBLING_RENDERED and SIBLING_UNRENDERED,
    (+ sibling-rendered.test.ts)  the curated corrections to SIMBAD's
                                  sibling word, and siblingRenderedSourceIds,
                                  the set they compose; its test holds both
                                  files to multiples.tsv
                                  (../classic-ids/label-merge/README.md#an-alias-stops-at-the-blend).
  pair-review-dispositions-       The pair-review queue's dispositions:
    pure.ts (+ test)              columns, closed basis set, reader,
                                  requireWitnessedKeeps (every basis
                                  recomputed), and
  pair-review-dispositions-       PAIR_REVIEW_DISPOSITIONS, declared
    source.ts                     (merge-derivation/pair-rule/README.md#disposing-a-queued-pair).
  build-membership-manifest.ts    `pnpm run build:membership` — loads the
                                  spine, the primaries, the
                                  overlay, the binding gates' evidence,
                                  the curated sibling lists,
                                  the three queues' dispositions
                                  and SIMBAD's TYC→HD pull, and emits data/membership/ plus the label
                                  merge's queue
                                  (data/classic-ids/label_flips.tsv) and its
                                  lineage, baseline rotation and change
                                  report (build/lineage-diff/membership.tsv)
                                  through emitArtifacts: all land, or none
                                  does, and only once
                                  membership-manifest-expected.json, the
                                  lineage size limit, the lineage invariants
                                  (../lineage/invariants/README.md) pass.
                                  Runs under the CI heap cap
                                  (../../util/heap-budget/README.md).
  membership-manifest-outputs.ts  MEMBERSHIP_OUTPUTS — every file the
                                  generator writes, as its emitArtifacts
                                  declaration (../../util/README.md), its
                                  lineage files included (MEMBERSHIP_LINEAGE,
                                  /src/catalog-format/pipeline-outputs/).
                                  Side-effect free.
  committed-artifacts.test.ts     Each of the codecs above round-trips
                                  its committed file byte for byte.
  membership-manifest-gate.test.ts
                                  The replacement parity gate, (i)–(iii) below,
                                  over the COMMITTED artifacts. LFS-gated.
  membership-manifest-expected.json
                                  Pinned count snapshot, staged by
                                  MEMBERSHIP_COUNT_STAGES. Refresh with
                                  --update-snapshots.
  membership-manifest-expected-json.ts
                                  MEMBERSHIP_COUNTS, its declaration
                                  (../../util/sources/README.md#a-snapshot).
  additions/                      The primaries' rows the spine lacks: their
                                  items, grouping, admission and outcomes.
                                  Own README.
  label-attestation/              Which classical labels a row keeps and the
                                  primary attesting each; the unattested
                                  ones leave the row. Own README.
  binding/                        A row's gaia_source_id from committed
                                  evidence alone: the four sources, both
                                  gates, the outcomes the derivation
                                  cannot settle by itself and the reviewed
                                  dispositions that settle them. Own README.
  magnitude-term/                 The union's second term — the V floor, its
                                  filter over the Gaia pull and the 5p
                                  astrometry that comes with it. Own README.
  merge-derivation/               The reviewed cell dispositions and the pair
                                  rule the seeds follow. Own README.
  positional-witness/             Whether a V/70A or Hipparcos position
                                  names one of a set of Tycho-2 entries,
                                  and the measured tolerances. Own README.
  seeding/                        The roster's records from the primaries' own
                                  links, which the spine side starts from.
                                  Own README.
  spine-comparison/               What each record ships against the spine's
                                  row, once decided: merge-divergence.tsv, and
                                  the folds. Own README.
```

The primaries load through `../spine/primaries-tables.ts`, shared with the
audit, so the two instruments read one table set.

## Columns

```
tyc  hip  hd  hd_alt  hr  hr_alt  gl  flam
gaia_source_id  binding  routes  term  origin_key
```

- The identifier cells carry the record's **final** labels: for a spine row
  the classic-ID label merge has already run
  (`../classic-ids/label-merge/README.md`), so `hd_alt` / `hr_alt` hold the
  alias lists and there is no second designation set to flip against. Bayer
  designations and proper names are the naming ladder's, by HR / HD / HIP
  (`../naming/README.md`).
- `binding` says how `gaia_source_id` is justified: `crosswalk_gated` (a TYC,
  HIP or CNS5 candidate the [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) gates passed), `simbad_corroborated` (the
  source SIMBAD's frozen cross-IDs hold under the record's own HIP, TYC or GJ,
  through the same gates), `reviewed` (the value a row of
  `data/membership/binding-review-dispositions.tsv` settles on stated
  evidence), `position_witnessed` (a source HIP2's position names or lands on, which no
  link proposed; [The star a HIP's position names](binding/README.md#the-star-a-hips-position-names),
  [The position witness](binding/README.md#the-position-witness)), or `none`. [Both gates weigh every candidate](binding/README.md#both-gates-weigh-every-candidate)
  is the rule.
- `term` is which side of [§ 1](/docs/catalog-driver.md#1-the-driver-model)'s union admitted the
  row — `primaries` or `magnitude`, or `sol` on the Sun's row, which neither
  side lists and which carries no identifier (`isSolRecord`);
  `magnitude-term/README.md` owns the magnitude side, its floor and its dedupe
  against the bindings derived below.
- `routes` names the primary attesting each classical cell
  (`hd:iv25|hip:i239|gl:cns5|tyc:tycho2`), computed by the audit's
  `attestIdentifiers` over the merged cells. A cell absent from the list is one
  no primary publishes; an unattested
  Flamsteed or HD cell leaves the row for `label-drops.tsv` instead
  ([The unattested labels leave the row](#the-unattested-labels-leave-the-row)).
- `origin_key` is the record's lineage origin key, the same one its lineage
  rows and identity row are keyed on
  ([Identity](../lineage/identity/README.md)). `readStars`
  carries it onto the record, so a later stage cites a record by it rather
  than re-deriving it from the identifier cells.

Rows are sorted by SID canonical key (`sortManifestRecords`), then TYC, then
source — a total order over content, so a regeneration diffs by what changed
and never by walk order. Sol is first, keyed `sol:sun` alone.

## The spine side

Each roster line becomes one manifest row, from cells seeded off the primaries
([Seeding](seeding/README.md)); [what the spine still supplies](seeding/README.md#what-is-still-read-from-the-spine)
is which records are on the roster and the Flamsteed backstop. The seeded cells pass
through `mergeClassicIdLabels`, **keyed on the binding derived below**, and this
build writes the resulting `data/classic-ids/label_flips.tsv`. **The merge happens
once, here.** What the records ship otherwise than the spine printed is
`data/membership/merge-divergence.tsv`
([The ledger](spine-comparison/README.md#the-ledger)), the property
[Parity is the manifest's gate now](../spine/README.md#parity-is-the-manifests-gate-now) rests on.
The record build reads the manifest's cells as final and runs no merge of its own.

<!-- count:membership-manifest/membership.binding.ships-none -->140<!-- /count --> roster rows reach no Gaia source, so no overlay entry reaches their
labels. One [close-pair verdict](../classic-ids/label-merge/README.md#the-close-pair-rule)
settles a label: Propus, where Gaia fits one source across a resolved Tycho-2
pair and its cross-match keys that source to the sibling, so the overlay would
hand η Gem the sibling's HD 253820 in place of its own HD 42995.

The binding is **derived**, not copied, and **nothing holds it against the
spine's `gaia_source_id` cell**: [The four sources, in precedence order](binding/README.md#the-four-sources-in-precedence-order)
walks four committed
sources through both gates and writes what survives. Its `binding.*` lineage
codes, folded into the count snapshot, pin what it reached over every spine row;
a code with a winner names the highest-precedence source proposing it
(`.tyc` / `.hip` / `.cns5` / `.simbad`), which is also what decides
`crosswalk_gated` against `simbad_corroborated`:

| Code | Rows | What it is |
|---|---|---|
| `bound.<lead>` | tyc <!-- count:membership-manifest/membership.binding.bound.tyc -->298,476<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.bound.hip -->751<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.bound.cns5 -->874<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.bound.simbad -->12,633<!-- /count --> | one source survives both gates, with no passing rival |
| `rescued.<lead>` | tyc <!-- count:membership-manifest/membership.binding.rescued.tyc -->0<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.rescued.hip -->0<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.rescued.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.rescued.simbad -->0<!-- /count --> | every candidate failed a gate, and the component witness binds ([Both gates weigh every candidate](binding/README.md#both-gates-weigh-every-candidate)) |
| `identified.<lead>` | tyc <!-- count:membership-manifest/membership.binding.identified.tyc -->22<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.identified.hip -->2<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.identified.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.identified.simbad -->4<!-- /count --> | every candidate failed a gate, and SIMBAD's one object for the HIP and the HIP's own position both name one the magnitude gate refused ([Identity outranks a blended magnitude](binding/README.md#identity-outranks-a-blended-magnitude)) |
| `position-placed` | <!-- count:membership-manifest/membership.binding.position-placed -->264<!-- /count --> | the HIP's own position names one source, and it binds over whatever the links chose ([The star a HIP's position names](binding/README.md#the-star-a-hips-position-names)); <!-- count:membership-manifest/membership.binding.position-placement-refused -->3<!-- /count --> more are refused by the magnitude gate |
| `position-nearest` | <!-- count:membership-manifest/membership.binding.position-nearest -->26<!-- /count --> · disputed <!-- count:membership-manifest/membership.binding.position-disputed -->1<!-- /count --> | nothing binds, and HIP2's position lands within 1″ of a floor source, the two met where their combined carried error is smallest, which binds ([The position witness](binding/README.md#the-position-witness)); disputed where Gaia's HIP cross-match names another source, and queued |
| `refused` | <!-- count:membership-manifest/membership.binding.refused -->175<!-- /count --> | no source binds — a derived refusal, not an absence. `unconfirmed` (<!-- count:membership-manifest/membership.binding.unconfirmed -->2<!-- /count -->) marks the refusals whose identity witness the HIP's position did not confirm and whose source the magnitude term admits; they are queued |
| `contested.<lead>` | tyc <!-- count:membership-manifest/membership.binding.contested.tyc -->25<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.contested.hip -->0<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.contested.cns5 -->2<!-- /count --> | the winner has a passing runner-up, so precedence chose and not the evidence; a winner SIMBAD alone proposes ranks below every other passing candidate, so none is contested. Ships the winner and queues the row |
| `collision` | <!-- count:membership-manifest/membership.binding.collision -->0<!-- /count --> | a second row derives the same source; both withheld and queued |
| `sol` | <!-- count:membership-manifest/membership.binding.sol -->1<!-- /count --> | |

The outcome is a property of the derivation alone, so a count moving is the
derivation moving. That is what replaced the frozen comparison: the `binding.*`
and `disposition.*` codes are the pins a binding change has to get past, in
place of a diff against a cell AT-HYG wrote.

How a row reaches its `gaia_source_id` — the four committed sources, the
precedence and consensus ranking, both gates, the `contested` /
`collision` outcomes the derivation cannot settle alone, and the reviewed
dispositions that settle them and outrank it wherever one keys a row — is
[the binding derivation](binding/README.md), which owns it.

## The unattested labels leave the row

A Flamsteed number no primary attests leaves the row for
`label-drops.tsv`: [Label attestation](label-attestation/README.md#the-unattested-labels-leave-the-row).

## The additions

The primaries' rows no roster record is — IV/25 Tycho-2 stars, I/239 HIPs, CNS5
census rows — are grouped into stars, bound through the spine's own
derivation and admitted under the collision guard's rule, or ledgered onto
the record they resolve to. The cohorts, the grouping, admission and its
outcomes, and why admission is not a promise of a record:
[The additions](additions/README.md).

## The parity gate

`membership-manifest-gate.test.ts`, over the committed artifacts — the
replacement for `../spine/inherited-spine-parity.test.ts`'s spine-less-ledger
arithmetic and label-flips replay:

- **(i)** every spine row resolves to exactly one manifest row, but for the one
  pair that [folds](spine-comparison/README.md#folds), which the test names. Each
  row is matched on the designations its record ships, which is the spine's row
  with every difference of `merge-divergence.tsv` applied (`withSpineDiffs`): a
  difference the ledger leaves out leaves the row matching nothing or another
  record.
  `matchSpineToManifest` resolves it through the classes SID allocation
  resolves a record by — `sameAsClasses` (`../../sid/sid-pure.ts`) over the
  manifest's designations plus `data/sid/sameas-overrides.tsv`, ambiguous
  designations dropped — the row keyed on its first ladder-ranked
  designation the graph knows. `../classic-ids/parity-ledger.test.ts` holds every
  SID canonical key the ledger takes off a record to another record that ships
  it, or to a same-as bridge.
- **(ii)** the manifest rows no spine row reaches are exactly the
  `admitted:*` rows of `additions-ledger.tsv`, per-reason counts pinned; every
  `component:` row names a manifest designation and is itself no manifest row.
- **No addition shares a designation with another record**, which is what says
  each mints on a classical key rather than falling through to its Gaia id.
  The <!-- count:membership-manifest/sharedDesignations -->67<!-- /count --> designations two rows do share are the spine's own — pinned, so a
  label change that makes another fails here.
- **The astrometry request covers every binding**: each `term = primaries`
  row's `gaia_source_id` is in the request, which reads no manifest, so this
  test holds the coverage ([covered by measurement](../astrometry-request/README.md#the-record-builds-sources-are-covered-by-measurement)).
- **The naming tables**: each `data/naming/eponyms.tsv` and
  `name_drops.tsv` row keys exactly one record, and none the authority names
  ([String designations](../naming/README.md#string-designations)), and each
  `data/naming/bayer_drops.tsv` row keys one record the Bayer join leaves
  bare, while exactly one other record holds its designation.
- **(iii)** the built catalogue's designation multiset equals the manifest's
  over the records the build produces — **every manifest row less the [§ 6.1](/docs/catalog-driver.md#61-record-parity)
  parks**, with no exclusions; the build reads the same cells the manifest
  publishes, so a dropped label is dropped in both. A row placement defers
  ships as the companion record promotion mints for its Gaia source
  ([Per-row pipeline](../parse/README.md#per-row-pipeline)), so a
  companion-only record holding an unparked manifest Gaia source counts
  too, less any synthetic key no stored same-as edge bridges. Needs a built catalogue, so it self-skips
  in the bare `test` job and runs in `build-catalog`'s full vitest.
- **The two joins.** Every disposition names a queue row on the same record
  and the same derived id, and every disposed row ships the value its
  disposition settled on (both files regular git, so this runs in every job).
  The converse does not hold and must not be asserted: a queue row need not be
  disposed, since an undisposed `contested` ships its winner while it waits.
  Every `label-drops.tsv` row keys a manifest row, and the per-reason counts
  are pinned.

## Membership lineage

`build:membership` is the lineage stage after `classic-ids`
(`membership-lineage-pure.ts`). `decideMembership` returns a
keyed outcome per decision — admission, fold, component, the spine
derivation's verdict with every candidate it refused, a disposition, an
addition's binding, each label flip and label drop — and
`membershipLineageRow` is the one serialiser, its `switch` exhaustive so a
new variant without a row fails typecheck. `ParamsOf` declares each code's
params beside the codes; the writer and the views both read through it, so
a renamed key fails typecheck on both sides. Every record gets an admission
row. `membershipLedgers` generates the six ledgers from those rows and the
identity rows alone; the first four are byte-identical to the files they
replaced as writers, and `merge-divergence.tsv` and `pair-review.tsv` were
born views ([The ledger](spine-comparison/README.md#the-ledger),
[The pair-review queue](merge-derivation/pair-rule/README.md#the-pair-review-queue)).

**The count snapshot is a fold of these rows.** `membership-manifest-expected.json`
is staged ([The staged snapshot](../../util/counts/README.md#the-staged-snapshot)):
`membership` is the stage's lines folded per live code (`countedStageLineage`),
`membership-derived` the counts no row decides — the label merge's coverage
partition, `sharedDesignations` and the alias tallies —
and `magnitude-term` the pull's partition, or `"absent"` while the floor is
null. A per-row fact orthogonal to a row's outcome is a row of its own
(`binding.consensus`, `unattested.<cell>`, `overlay.bright.*`, …), so no count
is kept by hand. Each admission code names the binding class the row ships
(`admit.spine.<class>`, `admit.<reason>.<class>`; a magnitude row is always
`gaia_native`). Totals the logs and the gate read — manifest rows, rows per
binding class, the review queue by verdict — are sums of codes
(`membershipTotals`), never snapshot keys.
Two zeros are assertions rather than keys: an unattested `hd` or `flam` cell,
and an admitted addition keyed on its Gaia id alone, each throw.

## Heap

`loadAndDecide` in `build-membership-manifest.ts` loads the tables and runs
`decideMembership`, returning only `MembershipDecisions` and the Tycho-2
cover's verdict (`tycho2Cover`: a shipped entry with no Tycho-2 row fails the
build, since `refresh:tycho2` [may be owed](../../pipeline/README.md#an-owed-re-pull)), so the tables and
the phases' indexes are unreachable before `membershipRecords` builds the
identity rows, lineage and ledgers. Nothing in `MembershipDecisions` may hold a
table, nor a closure over one: held through that step they run the build out
of heap intermittently at the cap ([Measured need](../../util/heap-budget/README.md#buildmembership)).

## The identifier columns are read, never re-derived

`readStars` takes `gaia_source_id` off the manifest column. The binding is
derived **once, here** — `binding` says on what basis — and re-deriving it in
the walk would decide it a second time, against whatever reference tables the
walk happened to load. A changed source_id changes the record's designation
set, hence its SID. `weighBinding` therefore has no caller on the
`build:catalog` path; this generator and the classic-ID overlay's gate are
its two.

The same holds for the classical cells: they are FINAL, the merge having run in
the generator, so the record build applies no label pass to them
(`../classic-ids/label-merge/README.md`).

## What the spine is still for

The spine stays committed as the baseline gate (i) reads, as the roster and the
Flamsteed backstop
([What is still read from the spine](seeding/README.md#what-is-still-read-from-the-spine)),
and as the side `merge-divergence.tsv` compares with. **Its
`gaia_source_id` and `mag` columns are no longer read by anything**: the
derivation stands on its own outputs ([The spine side](#the-spine-side)) and the V ≤ 3 coverage
counters take the printed-V cascade the binding gate already weighs each row
against. Since the label merge moved onto the derived binding,
`build:classic-ids` does not read this file at all. After the swap release the
baseline becomes the previous manifest. The per-column, per-consumer
retirement plan and its order: [§ 3.2](/docs/catalog-driver.md#32-retiring-the-spines-consumers--per-column-per-consumer-in-order).
