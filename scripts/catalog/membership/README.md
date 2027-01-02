# The membership manifest — the primaries-derived membership term

`data/membership/membership-manifest.tsv` is one row per record: every star a
primary catalogue names, seeded from the primaries' own links
([Seeding](seeding/README.md)), plus the V <= 11 magnitude term on top
(`magnitude-term/README.md`); the
count snapshot holds each part as its admission codes
([Membership lineage](#membership-lineage)). **`readStars` walks it, and
membership is exactly these rows less the [§ 6.1](/docs/catalog-driver.md#61-record-parity) parks**
([Per-row pipeline](../parse/README.md#per-row-pipeline)). The contract is
[§ 3.1](/docs/catalog-driver.md#31-the-membership-rule).

The manifest is a **pure function of committed inputs**, so it takes the
ordinary regenerate-and-diff gate: CI runs `pnpm run build:membership`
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
  component-ledger-tsv.ts         The ledgers' codecs, one leaf each:
  binding-review-tsv.ts           header check, decode and sort order. The
                                  Flamsteed refusals' is ../flamsteed/'s.
  pair-review-tsv.ts
  v70a-listed-tsv.ts
  ledger-rows-pure.ts             Their columns, row types and closed sets,
                                  apart from the codecs so the row-assembly
                                  rules reach no ledger file. The review
                                  queue's carries the key a disposition joins
                                  on. Also the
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
                                  ledgers as views of it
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
                                  in order — seeding, binding/settle, the
                                  primaries' rows, the magnitude rows —
                                  and joins their
                                  rows and outcomes.
                                  It keys each seeded row, refusing two on
                                  one primary row.
                                  membershipRecords writes those up as the
                                  sorted rows, lineage, identity and
                                  ledgers (#heap). The test covers every
                                  phase through both. Pure.
  primaries-rows-pure.ts          primariesRows: the label merge on the
                                  settled bindings, each row's Flamsteed
                                  number, one manifest row per seeded record,
                                  the label flips' outcomes. Pure.
  retired-merge-codes.ts          The lineage codes of the retired merge
                                  derivation and spine comparison, kept
                                  declared.
  retired-split-codes.ts          Those of the two paths records once took,
                                  the same.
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
                                  primaries, the overlay, the binding gates' evidence,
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
  label-attestation/              A row's Flamsteed number and the primary
                                  attesting each classical label. Own README.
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
  release-baseline/               The manifest against the last release's: the
                                  baseline copy, the change and re-key lists,
                                  and what the parity gate checks. Own README.
  seeding/                        Every primaries record, from the primaries'
                                  own links. Own README.
```

The primaries load through `../primaries/primaries-tables.ts`, which
`build:astrometry-request` reads too.

## Columns

```
tyc  hip  hd  hd_alt  hr  hr_alt  gl  flam
gaia_source_id  binding  routes  term  origin_key
```

- The identifier cells carry the record's **final** labels: the classic-ID
  label merge has already run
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
  (`hd:iv25|hip:i239|gl:cns5|tyc:tycho2`), computed by
  `attestIdentifiers` ([label-attestation/](label-attestation/README.md)) over the merged cells. A cell absent from the list is one
  no primary publishes; an unattested HD cell fails the build.
- `flam` is the whole designation, number and constellation (`37 Psc`): the
  number's constellation is not always the one the star's Bayer letter is named
  for ([The rule](../flamsteed/README.md#the-rule)).
- `origin_key` is the record's lineage origin key, the same one its lineage
  rows and identity row are keyed on
  ([Identity](../lineage/identity/README.md)). `readStars`
  carries it onto the record, so a later stage cites a record by it rather
  than re-deriving it from the identifier cells.

Rows are sorted by SID canonical key (`sortManifestRecords`), then TYC, then
source — a total order over content, so a regeneration diffs by what changed
and never by walk order. Sol is first, keyed `sol:sun` alone.

## The primaries' rows

Every primaries record takes one path, whichever catalogue founds it: seeded off
the primaries' links ([Seeding](seeding/README.md)), bound, settled by a review
disposition where one keys it, its labels merged, its Flamsteed number taken. The
seeded cells pass through `mergeClassicIdLabels`, **keyed on the binding derived
below**, and this build writes the resulting
`data/classic-ids/label_flips.tsv`. **The merge happens once, here.**
The record build reads the manifest's cells as final and runs no merge of its own.
`primariesRows` throws on a record with no classical designation, so SID
allocation keys every one on `hip:`, `hd:`, `hr:` or `gl:`, never on its Gaia id.

<!-- count:membership-manifest/membership.binding.unbound -->1,493<!-- /count --> records reach no Gaia source, so no overlay entry reaches their
labels. One [close-pair verdict](../classic-ids/label-merge/README.md#the-close-pair-rule)
settles a label: Propus, where Gaia fits one source across a resolved Tycho-2
pair and its cross-match keys that source to the sibling, so the overlay would
hand η Gem the sibling's HD 253820 in place of its own HD 42995.

**An admitted row is not a promise of a record.** It walks the
[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) cascades,
and one that reaches no owned parallax or no V parks on
`data/membership/parked-ledger.tsv`
([Per-row pipeline](../parse/README.md#per-row-pipeline)).

The binding is **derived**, not copied:
[The four sources, in precedence order](binding/README.md#the-four-sources-in-precedence-order)
walks four committed
sources through both gates and writes what survives. Its `binding.*` lineage
codes, folded into the count snapshot, pin what it reached over every record;
a code with a winner names the highest-precedence source proposing it
(`.tyc` / `.hip` / `.cns5` / `.simbad`), which is also what decides
`crosswalk_gated` against `simbad_corroborated`:

| Code | Rows | What it is |
|---|---|---|
| `bound.<lead>` | tyc <!-- count:membership-manifest/membership.binding.bound.tyc -->353,813<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.bound.hip -->879<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.bound.cns5 -->3,728<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.bound.simbad -->16,610<!-- /count --> | one source survives both gates, with no passing rival |
| `rescued.<lead>` | tyc <!-- count:membership-manifest/membership.binding.rescued.tyc -->0<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.rescued.hip -->0<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.rescued.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.rescued.simbad -->0<!-- /count --> | every candidate failed a gate, and the component witness binds ([Both gates weigh every candidate](binding/README.md#both-gates-weigh-every-candidate)) |
| `identified.<lead>` | tyc <!-- count:membership-manifest/membership.binding.identified.tyc -->23<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.identified.hip -->3<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.identified.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.identified.simbad -->4<!-- /count --> | every candidate failed a gate, and SIMBAD's one object for the HIP and the HIP's own position both name one the magnitude gate refused ([Identity outranks a blended magnitude](binding/README.md#identity-outranks-a-blended-magnitude)) |
| `position-placed` | <!-- count:membership-manifest/membership.binding.position-placed -->267<!-- /count --> | the HIP's own position names one source, and it binds over whatever the links chose ([The star a HIP's position names](binding/README.md#the-star-a-hips-position-names)); <!-- count:membership-manifest/membership.binding.position-placement-refused -->3<!-- /count --> more are refused by the magnitude gate |
| `position-nearest` | <!-- count:membership-manifest/membership.binding.position-nearest -->28<!-- /count --> · disputed <!-- count:membership-manifest/membership.binding.position-disputed -->1<!-- /count --> | nothing binds, and HIP2's position lands within 1″ of a floor source, the two met where their combined carried error is smallest, which binds ([The position witness](binding/README.md#the-position-witness)); disputed where Gaia's HIP cross-match names another source, and queued |
| `refused` | <!-- count:membership-manifest/membership.binding.refused -->1,528<!-- /count --> | no source binds — a derived refusal, not an absence. `unconfirmed` (<!-- count:membership-manifest/membership.binding.unconfirmed -->16<!-- /count -->) marks the refusals whose identity witness the HIP's position did not confirm and whose source the magnitude term admits; they are queued |
| `contested.<lead>` | tyc <!-- count:membership-manifest/membership.binding.contested.tyc -->55<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.contested.hip -->0<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.contested.cns5 -->26<!-- /count --> | the winner has a passing runner-up, so precedence chose and not the evidence; a winner SIMBAD alone proposes ranks below every other passing candidate, so none is contested. Ships the winner and queues the row |
| `no-owner` | <!-- count:membership-manifest/membership.binding.no-owner -->0<!-- /count --> | a second record derives the same source and no HIP says whose it is; both withheld and queued |
| `sol` | <!-- count:membership-manifest/membership.binding.sol -->1<!-- /count --> | |

A record that left its source to another's HIP writes `binding.yielded` beside its
verdict, <!-- count:membership-manifest/membership.binding.yielded -->14<!-- /count --> of them
([A source two records reach](binding/README.md#a-source-two-records-reach)).

The outcome is a property of the derivation alone, so a count moving is the
derivation moving: the `binding.*`
and `disposition.*` codes are the pins a binding change has to get past.

How a row reaches its `gaia_source_id` — the four committed sources, the
precedence and consensus ranking, both gates, the outcomes the derivation cannot
settle alone, and the reviewed
dispositions that settle them and outrank it wherever one keys a row — is
[the binding derivation](binding/README.md), which owns it.

## The parity gate

`membership-manifest-gate.test.ts`, over the committed artifacts:

- **(i)** the manifest is the last release's plus exactly the differences listed
  in `release-changes.tsv` and `release-rekeys.tsv`, over every column
  ([The gate](release-baseline/README.md#the-gate)). A record added, dropped or
  relabelled off the lists fails it.
- **(ii)** every IV/25 entry and I/239 HIP is on a manifest row, or on
  `component-ledger.tsv`, each row of which names a manifest designation and is
  itself no manifest row
  ([An entry that is a component](seeding/README.md#an-entry-that-is-a-component)).
- **A designation is shared only between records that each have a HIP**, which
  is what says every other record keys on its own. The <!-- count:membership-manifest/sharedDesignations -->72<!-- /count --> shared — one HD
  two HIPs of a pair print, and the HR with it — are pinned, so a label change
  that makes another fails here.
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
  in the bare `test` job and runs in `test.yml`'s `tests-with-build`.
- **The two joins.** Every disposition names a queue row on the same record
  and the same derived id, and every disposed row ships the value its
  disposition settled on (both files regular git, so this runs in every job).
  The converse does not hold and must not be asserted: a queue row need not be
  disposed, since an undisposed `contested` ships its winner while it waits.

## Membership lineage

`build:membership` is the lineage stage after `classic-ids`
(`membership-lineage-pure.ts`). `decideMembership` returns a
keyed outcome per decision — admission, a primary's row that founds no record, the
binding derivation's verdict with every candidate it refused, a disposition,
each label flip and Flamsteed number — and
`membershipLineageRow` is the one serialiser, its `switch` exhaustive so a
new variant without a row fails typecheck. Each live code
[declares its params](../lineage/reason-codes/README.md#declared-params);
the writer and the views both read through that type, so
a renamed key fails typecheck on both sides. A cell with no value is left out
of a row's params (`present`), and the ledger views put the empty cell back
(`ledgerCells`). Every record gets an admission
row. `membershipLedgers` generates the ledgers from those rows and the
identity rows alone; `pair-review.tsv` was born a view
([The pair-review queue](merge-derivation/pair-rule/README.md#the-pair-review-queue)).
The two lists against the last release are no decision and no view: they compare
two manifests ([The two lists](release-baseline/README.md#the-two-lists)).

**The count snapshot is a fold of these rows.** `membership-manifest-expected.json`
is staged ([The staged snapshot](../../util/counts/README.md#the-staged-snapshot)):
`membership` is the stage's lines folded per live code (`countedStageLineage`),
`membership-derived` the counts no row decides — the label merge's coverage
partition, `sharedDesignations`, the alias tallies and the
[differences from the last release](release-baseline/README.md#the-summary) —
and `magnitude-term` the pull's partition, or `"absent"` while the floor is
null. A per-row fact orthogonal to a row's outcome is a row of its own
(`binding.consensus`, `unattested.<cell>`, `overlay.bright.*`, …), so no count
is kept by hand. Each admission code names the catalogue that founds the row and
the binding class it ships (`admit.tycho2.<class>`, `admit.i239.<class>`,
`admit.cns5.<class>`, `admit.v70a-cohort.<class>`, `admit.sun`; a magnitude row is
always `gaia_native`). Totals the logs and the gate read — manifest rows, rows per
binding class, the review queue by verdict — are sums of codes
(`membershipTotals`), never snapshot keys.
Two zeros are assertions rather than keys: an unattested `hd` or `flam` cell,
and a primaries record keyed on its Gaia id alone, each throw.

## Heap

`main` is a chain of stages
([A step is a chain of stages](../../util/heap-budget/README.md#a-step-is-a-chain-of-stages)):
`loadAndDecide`, `recordMembership`, `membershipEmission`. `loadAndDecide`
loads the tables and runs
`decideMembership`, returning only `MembershipDecisions`, the magnitude term's
count block and the Tycho-2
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
