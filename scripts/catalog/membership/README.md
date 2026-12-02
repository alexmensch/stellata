# The membership manifest — the primaries-derived membership term

`data/membership/membership-manifest.tsv` is one row per record the frozen
primaries admit: the spine's <!-- count:inherited-spine/rows -->313,257<!-- /count --> rows re-keyed on the designations the
primaries publish for them, less the one a correction folds
([Correcting a merge decision](#correcting-a-merge-decision)), plus the records the primaries name
that AT-HYG's subset never carried, and the V <= 11 magnitude term on top
(`magnitude-term/README.md`) — 975,373 rows in all, measured 2026-11-12; the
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
                                  sets, isSol. manifestRecord is the file
                                  decoder's constructor;
                                  primariesManifestRecord and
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
  membership-manifest-pure.ts     buildMembership: wiring only. Applies the
    (+ test)                      corrections, checks the pair dispositions'
                                  witnesses, then runs each phase in order
                                  — the pair rule, binding/spine-settle and
                                  the spine side (repeated until SIMBAD's
                                  check refuses no move), the merge
                                  derivation, the spine side again with its
                                  derived-only edits, the
                                  fold check,
                                  additions/admission, the magnitude rows —
                                  and joins their rows,
                                  outcomes and identity rows. The test
                                  covers every phase through it. Pure.
  spine-side-pure.ts              The spine side: the label merge on the
                                  settled bindings, the derived-only label
                                  edits over it, the unattested labels
                                  dropped, one manifest row per kept spine
                                  row, the label flips' outcomes. Pure.
  label-attestation-pure.ts       Which labels a row keeps
                                  (attestedLabels, the kept row with its own
                                  attestation) and its routes column with
                                  the unattested outcomes (routedRow), for
                                  spine rows and additions alike. Pure.
  spine-match-pure.ts             matchSpineToManifest, the parity gate's
                                  spine ↔ manifest matcher, and
                                  withRecordMoves, the spine rows as the
                                  pair rule's HIP moves leave them. Pure.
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
    source.ts                     (merge-derivation/README.md#disposing-a-queued-pair).
  build-membership-manifest.ts    `pnpm run build:membership` — loads the
                                  spine and its corrections, the primaries, the
                                  overlay, the binding gates' evidence,
                                  the curated sibling lists,
                                  both queues' dispositions
                                  and SIMBAD's TYC→HD pull, and emits data/membership/ plus the label
                                  merge's queue
                                  (data/classic-ids/label_flips.tsv) and its
                                  lineage, baseline rotation and change
                                  report (build/lineage-diff/membership.tsv)
                                  through emitArtifacts: all land, or none
                                  does, and only once
                                  membership-manifest-expected.json, the
                                  lineage budget, the lineage invariants
                                  (../lineage/README.md#invariants) pass.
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
  binding/                        A row's gaia_source_id from committed
                                  evidence alone: the four sources, both
                                  gates, the outcomes the derivation
                                  cannot settle by itself and the reviewed
                                  dispositions that settle them. Own README.
  magnitude-term/                 The union's second term — the V floor, its
                                  filter over the Gaia pull and the 5p
                                  astrometry that comes with it. Own README.
  merge-derivation/               Each spine row's merge decision held
                                  against what the primaries' own links
                                  derive, the pair rule it applies, and the
                                  divergence ledger it writes. Own README.
  positional-witness/             Whether a V/70A or Hipparcos position
                                  names one of a set of Tycho-2 entries,
                                  and the measured tolerances. Own README.
  spine-corrections/              The curated corrections to AT-HYG's merge
                                  decisions, and the spine they leave. Own
                                  README.
```

The primaries load through `../spine/primaries-tables.ts`, shared with the
audit, so the two instruments read one table set.

## Columns

```
tyc  hip  hd  hd_alt  hr  hr_alt  gl  flam  proper
gaia_source_id  binding  routes  term  origin_key
```

- The identifier cells carry the record's **final** labels: for a spine row
  the classic-ID label merge has already run
  (`../classic-ids/label-merge/README.md`), so `hd_alt` / `hr_alt` hold the
  alias lists and there is no second designation set to flip against. `proper`
  is the spine's printed cell on spine rows and empty on additions. Bayer
  designations are the naming ladder's, from the authority's tables by
  HR / HD / HIP (`../naming/README.md`).
- `binding` says how `gaia_source_id` is justified: `crosswalk_gated` (a TYC,
  HIP or CNS5 candidate the [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) gates passed), `simbad_corroborated` (the
  source SIMBAD's frozen cross-IDs hold under the record's own HIP, TYC or GJ,
  through the same gates), `reviewed` (the value a row of
  `data/membership/binding-review-dispositions.tsv` settles on stated
  evidence), `position_witnessed` (the floor source HIP2's carried position
  lands on, nothing else binding; [The position witness](binding/README.md#the-position-witness)), or `none`. [Both gates weigh every candidate](binding/README.md#both-gates-weigh-every-candidate)
  is the rule.
- `term` is which side of [§ 1](/docs/catalog-driver.md#1-the-driver-model)'s union admitted the
  row — `primaries` or `magnitude`; `magnitude-term/README.md` owns the
  other side, its floor and its dedupe against the bindings derived below.
- `routes` names the primary attesting each classical cell
  (`hd:iv25|hip:i239|gl:cns5|tyc:tycho2`), computed by the audit's
  `attestSpineRow` over the merged cells. A cell absent from the list is one
  no primary publishes — <!-- count:membership-manifest/membership.unattested.proper -->46<!-- /count --> today, proper names naming no longer
  reads ([String designations](../naming/README.md#string-designations)); an unattested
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

Each spine row becomes one manifest row. The generator reads the spine as the
frozen record of AT-HYG's **merge decisions** — which designations name one
star — which is the one thing AT-HYG supplies that no primary does
([§ 3.1](/docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)). The spine's identifier cells then pass
through `mergeClassicIdLabels`, **keyed on the binding derived below and never
on the frozen cell**, and this build writes the resulting
`data/classic-ids/label_flips.tsv`. **The merge happens once, here**, and one
producer is what says that queue enumerates every departure from the spine's
cells — the property replayed by [Parity is the manifest's gate now](../spine/README.md#parity-is-the-manifests-gate-now).
The record build reads the manifest's cells as final and
runs no merge of its own.

Keying on the derivation is what lets a filled binding carry labels: <!-- count:membership-manifest/membership.binding.ships-none -->181<!-- /count --> spine
rows reach no source against the frozen column's 1,371, and the difference is
where the overlay can now speak. It moves five cells today — HD 2094 onto
HIP 1997, whose own addition row folds away as a component (a [§ 7](/docs/catalog-driver.md#7-identity-and-ordering-rules) merge,
retiring `hd:2094` in favour of `hip:1997`); GJ 9013 onto Ankaa; GJ 9257AB onto
Tegmine; `Gl 596.1A` to `GJ 9527` on ψ Ser under CNS5's renumbering; and one
curated refusal ([Curated overrides](../classic-ids/label-merge/README.md#curated-overrides-and-what-does-not-belong-in-them)):
Propus, where
Gaia fits one source across a resolved Tycho-2 pair and its cross-match keys
that source to the sibling, so the overlay would hand η Gem the sibling's
HD 253820 in place of its own HD 42995. Gl 563.2
A/B, whose letters AT-HYG swapped, is reached mechanically now the merge scores
`gl` on the component the two sides name ([The gl comparison is specificity-aware](../classic-ids/label-merge/README.md#the-gl-comparison-is-specificity-aware)).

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
| `bound.<lead>` | tyc <!-- count:membership-manifest/membership.binding.bound.tyc -->298,284<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.bound.hip -->768<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.bound.cns5 -->838<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.bound.simbad -->12,685<!-- /count --> | one source survives both gates, with no passing rival |
| `rescued.<lead>` | tyc <!-- count:membership-manifest/membership.binding.rescued.tyc -->2<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.rescued.hip -->0<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.rescued.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.rescued.simbad -->1<!-- /count --> | every candidate failed a gate, and the component witness binds ([Both gates weigh every candidate](binding/README.md#both-gates-weigh-every-candidate)) |
| `identified.<lead>` | tyc <!-- count:membership-manifest/membership.binding.identified.tyc -->22<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.identified.hip -->2<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.identified.cns5 -->0<!-- /count --> · simbad <!-- count:membership-manifest/membership.binding.identified.simbad -->4<!-- /count --> | every candidate failed a gate, and SIMBAD's one object for the HIP and the HIP's own position both name one the magnitude gate refused ([Identity outranks a blended magnitude](binding/README.md#identity-outranks-a-blended-magnitude)) |
| `positioned` | <!-- count:membership-manifest/membership.binding.positioned -->170<!-- /count --> · disputed <!-- count:membership-manifest/membership.binding.position-disputed -->16<!-- /count --> | nothing binds, and HIP2's position carried to Gaia's epoch lands within 1″ of a floor source, which binds ([The position witness](binding/README.md#the-position-witness)); disputed where Gaia's HIP cross-match names another source, and queued |
| `refused` | <!-- count:membership-manifest/membership.binding.refused -->218<!-- /count --> | no source binds — a derived refusal, not an absence. `unconfirmed` (<!-- count:membership-manifest/membership.binding.unconfirmed -->2<!-- /count -->) marks the refusals whose identity witness the HIP's position did not confirm and whose source the magnitude term admits; they are queued |
| `contested.<lead>` | tyc <!-- count:membership-manifest/membership.binding.contested.tyc -->217<!-- /count --> · hip <!-- count:membership-manifest/membership.binding.contested.hip -->24<!-- /count --> · cns5 <!-- count:membership-manifest/membership.binding.contested.cns5 -->4<!-- /count --> | the winner has a passing runner-up, so precedence chose and not the evidence; a winner SIMBAD alone proposes ranks below every other passing candidate, so none is contested. Ships the winner and queues the row |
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

**A label no primary attests leaves the row.** After the merge, an HD —
display cell or alias — that IV/25, V/50 and I/239's own `HD` column all
lack, and a Flamsteed number IV/27A, WGSN and SIMBAD's accepted numbers
([Which SIMBAD numbers are Flamsteed numbers](../simbad/README.md#which-simbad-numbers-are-flamsteed-numbers))
all lack for the star, are emptied into `data/membership/label-drops.tsv`: one
row per cell, keyed on the manifest row as it stands afterwards, under
`hd_unattested` or `flamsteed_unattested`. Today that is <!-- count:membership-manifest/membership.label-drop.hd-unattested -->1<!-- /count --> HD — HD 336196
on HIP 90265, where I/239 prints HD 336187 — and <!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> Flamsteed numbers the
rule refuses (`1 Ara`, `11 Sgr`, `18 UMi`, each on `flamsteed-refusals.tsv`).

**An attested HD that is another HIP's leaves the row too** (`hd_other_hip`):
I/239 prints no HD for the record's own HIP, both I/239's `HD` column and
SIMBAD's identifier pull give the HD to a different HIP, and the spine record
carrying that HIP ships the HD after the label merge. The drop therefore only
ever removes a second copy of a designation another record keeps. Where the
other record ships a different HD, or I/239 prints another HD for the record's
own HIP, the two records hold a swapped or split pair, which is the close-pair
rule's question, not a drop. SIMBAD's identifier pull covers only the objects
`simbad_sptype` reached, so where it holds no object for the other HIP the HD
stays and the row says so in lineage
(`label-drop.not-taken.hd-simbad-silent`, <!-- count:membership-manifest/membership.label-drop.not-taken.hd-simbad-silent -->0<!-- /count --> today) rather than reading
SIMBAD's silence as dissent. Today <!-- count:membership-manifest/membership.label-drop.hd-other-hip -->1<!-- /count -->: HD 96600 on HIP 54335,
which I/239 and SIMBAD both give to HIP 54355.

<a id="simbad-attests-it-never-fills"></a>**SIMBAD attests a Flamsteed
cell; it never supplies one.** IV/27A's own Flamsteed column reaches 212 in
Puppis and 89 in Centaurus, so the rule's range admits numbers the IAU WGSN
designates as Gould numbers (`171 G. Pup`) and cannot tell the two apart; a
SIMBAD number agreeing with a cell the record already carries is two
witnesses, a SIMBAD number alone is one. Filling an empty cell waits on a
primary Flamsteed edition (`stellata-hooj.46.3`).

**No dropped label keys its record**, which is the same question [§ 7](/docs/catalog-driver.md#7-identity-and-ordering-rules) asks
of a dropped binding and the reason neither queue writes a SID event. A
Flamsteed number is not a designation at all, so it cannot move a key. An
HD can, so the gate states the rule rather than the coincidence: whatever keys
the row after the drop must already outrank the cell it lost. Dropping the
display HD promotes the first surviving alias into it, so the cell a record
publishes stays the one a primary attests.

## Correcting a merge decision

Where review found AT-HYG's merge decision wrong, `spine-corrections.tsv`
rewrites a row's `tyc` or folds the row onto its duplicate before anything
else reads the spine. The file, its checks and the folds' identity rule:
[Correcting a merge decision](spine-corrections/README.md#correcting-a-merge-decision).

## The additions

The primaries' rows the spine lacks — IV/25 Tycho-2 stars, I/239 HIPs, CNS5
census rows — are grouped into stars, bound through the spine's own
derivation and admitted under the collision guard's rule, or ledgered onto
the record they resolve to. The cohorts, the grouping, admission and its
outcomes, and why admission is not a promise of a record:
[The additions](additions/README.md).

## The parity gate

`membership-manifest-gate.test.ts`, over the committed artifacts — the
replacement for `../spine/inherited-spine-parity.test.ts`'s spine-less-ledger
arithmetic and label-flips replay:

- **(i)** every spine row resolves to exactly one manifest row — with the
  folds of [Correcting a merge decision](#correcting-a-merge-decision) as the only exception, whose count is
  pinned and whose every pair is checked, so a second row landing on someone
  else's record still fails. Each row is matched on the designations its
  record answers to once the pair rule has moved a HIP onto another spine
  record (`withRecordMoves`, over the ledgered moves, count pinned;
  [Applying the pair rule](merge-derivation/README.md#applying-the-pair-rule)).
  `matchSpineToManifest` resolves it through the classes SID allocation
  resolves a record by — `sameAsClasses` (`../../sid/sid-pure.ts`) over the
  manifest's designations plus `data/sid/sameas-overrides.tsv`, ambiguous
  designations dropped — the row keyed on its first ladder-ranked
  designation the graph knows. A lower-ranked
  designation the merge moved to a sibling does not split the match, because
  the SID never rode on it — which `../classic-ids/parity-ledger.test.ts` pins
  from the other side. **10** `hd` / `hr` cells move that way today; the figure
  is derived rather than pinned, so recompute it rather than trusting this
  line:

  ```
  awk -F'\t' 'NR>1 && ($3=="hd"||$3=="hr") {
    if ($4!="") spine[$3 FS $4]=$1
    if ($6!="") rows[NR]=$1 FS $3 FS $6 }
    END { for (r in rows) { split(rows[r], f, FS)
            k=f[2] FS f[3]; if (k in spine && spine[k]!=f[1]) n++ }
          print n+0 }' data/classic-ids/label_flips.tsv
  ```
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
(`membership-lineage-pure.ts`). `buildMembership` returns a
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
born views ([The divergence ledger](merge-derivation/README.md#the-divergence-ledger),
[The pair-review queue](merge-derivation/README.md#the-pair-review-queue)).

**The count snapshot is a fold of these rows.** `membership-manifest-expected.json`
is staged ([The staged snapshot](../../util/counts/README.md#the-staged-snapshot)):
`membership` is the stage's lines folded per live code (`countedStageLineage`),
`membership-derived` the counts no row decides — the label merge's coverage
partition, `sharedDesignations`, the alias tallies and `spineCellsCorrected` —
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

The spine stays committed as the baseline gate (i) reads, as the record of
AT-HYG's merge decisions — which designations name one star — that the
generator re-keys (with the corrections of [Correcting a merge decision](#correcting-a-merge-decision)
applied), and as the inherited label cells the merge above starts from. **Its
`gaia_source_id` and `mag` columns are no longer read by anything**: the
derivation stands on its own outputs ([The spine side](#the-spine-side)) and the V ≤ 3 coverage
counters take the printed-V cascade the binding gate already weighs each row
against. Since the label merge moved onto the derived binding,
`build:classic-ids` does not read this file at all. After the swap release the
baseline becomes the previous manifest. The per-column, per-consumer
retirement plan and its order: [§ 3.2](/docs/catalog-driver.md#32-retiring-the-spines-consumers--per-column-per-consumer-in-order).
