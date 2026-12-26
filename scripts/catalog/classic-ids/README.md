# Classic-ID overlay build

Joins the four frozen CDS classic-designation tables onto Gaia DR3 source_ids
and writes `data/classic-ids/classic_id_overlay.tsv`. Contract:
[§ 2](/docs/catalog-driver.md#2-identifier-sources--frozen-cds-files-not-live-simbad) (sources), [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) (HD route, ambiguity, precedence)
and [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) (the designation-constellation cascade); measured coverage, and why the
inherited spine is load-bearing beside it, [Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority).

Two entry points, and they split cleanly: **this build joins the overlay,
`build:membership` applies it.**

- `pnpm run build:classic-ids` regenerates the committed overlay and its two
  gate queues, asserted byte-identical in CI. It reads no spine, merges nothing.
- `build:membership` runs `mergeClassicIdLabels` as it assembles each manifest
  row, keyed on the binding it derived, and writes
  `data/classic-ids/label_flips.tsv` (`label-merge/README.md`). The record
  build reads the merged cells off the manifest and takes only
  `designationConstellation` ([The designation constellation](designation-constellation/README.md#the-designation-constellation)),
  where the naming ladder starts each record's `desigCon`.

## Subfolders

- `label-merge/` — the per-identifier rule that turns this overlay and the
  spine's cells into the manifest's final labels, with the collision guard,
  the curated overrides and the review queue. Imports this folder's overlay
  codec; nothing here imports back.
- `designation-constellation/` — the constellation a Bayer / Flamsteed
  designation is named for, by designation through IV/27A, and the cascade
  the naming ladder runs above it. Imports this folder's `CrossIndexRow` type
  only.

## Files in this area

```
scripts/catalog/classic-ids/
  build-classic-id-overlay.ts     I/O orchestrator: reads the frozen tables,
                                  both Gaia cross-walks and the gate's three
                                  evidence tables, and emits the overlay, its
                                  lineage and the two gate queues viewed from
                                  it through emitArtifacts, so a drifted count
                                  snapshot or a lineage budget overrun lands
                                  none of them. Runs under the CI heap cap
                                  (../../util/heap-budget/).
  classic-id-overlay-outputs.ts   CLASSIC_ID_OUTPUTS — the overlay, its two
                                  gate queues and its lineage files
                                  (CLASSIC_IDS_LINEAGE) as the build's
                                  emitArtifacts declaration
                                  (../../util/README.md). Side-effect free.
  classic-id-lineage-pure.ts      This stage's lineage (#classic-id-lineage):
    (+ test)                      reason codes, one row per designation, the
                                  refused and route rows, and the two gate
                                  queues as views of them. Pure.
  classic-id-keys.ts              CLASSIC_ID_KEYS: each row's key, from the
                                  declaration of the catalogue row it reads;
                                  the build and the unit suite share it.
  binding-candidates.ts           `loadClassicIdCrossWalks`, every table the
                                  overlay join reads, as one `OverlayWalks`.
                                  ../astrometry-request/ runs the same join
                                  off the primaries tables it already holds
                                  (README.md#the-gates-evidence-has-to-be-pulled).
  cns5-source.ts                  CNS5, IV/25 and V/50, declared
  tyc2-hd-source.ts               (../../util/sources/). The parsers
  bsc5-source.ts                  stay in classic-ids-parse.ts. TYC2_HD is
                                  IV/25 with tyc2_hd_corrections.tsv
                                  applied (#crossed-hd-numbers), so
                                  every reader sees the corrected table.
  classic-ids-parse.ts (+ test)   The four frozen-TSV parsers, plus the
                                  curated IV/27A and Tycho-2 HD corrections
                                  and their application, to SIMBAD's TYC → HD
                                  pull as well as IV/25. The gate's
                                  HIP → printed-V slice is
                                  ../photometry/hip-photometry-parse-pure.ts, shared
                                  with the V cascade's bright tier. CNS5's row
                                  also carries the astrometry half of the
                                  slice, which `cns5AstrometryByGj` keys on the
                                  record's own GJ and `lookupCns5Astrometry`
                                  reads back — one GJ fold for the direction
                                  cascade's `cns5` tier, the PM rescue and the
                                  parallax cascade's `cns5_plx` tier alike, and
                                  no bare-number fold beneath it (README.md#the-gj-fold-stops-at-the-component). This folder parses
                                  that file, ../distance/ routes on it. Motion
                                  and parallax arrive as a
                                  `CitedProperMotion` / `CitedParallax`
                                  (../cited-proper-motion.ts,
                                  ../cited-parallax.ts) so the skip rules can
                                  read the citation, and the parallax carries
                                  CNS5's own `e_plx_mas` — why each matters,
                                  /data/classic-ids/README.md#the-astrometry-re-slice.
  cns5-fixture.ts                 Test-only Cns5Row / Cns5Astrometry builders.
                                  A module, not a test-file export: four suites
                                  across two folders build these, so a new
                                  column lands in one place.
  classic-id-overlay-tsv.ts       CLASSIC_ID_OVERLAY, the overlay's codec,
                                  with the Map adapters overlayRows /
                                  overlayMap. The entry shape and the
                                  value separator live in
                                  classic-id-overlay-pure.ts, so a module
                                  that only needs them does not reach the
                                  artifact.
  route-disagreements-tsv.ts      The two gate queues' codecs:
  rejected-bindings-tsv.ts        ROUTE_DISAGREEMENTS, REJECTED_BINDINGS;
                                  their rows come from the lineage views.
  route-disagreements-review-     ROUTE_DISAGREEMENTS_REVIEW: the curated
    source.ts                     disposition of each route-disagreement
                                  row, declared; read by parity-ledger.test.ts.
  committed-artifacts.test.ts     The overlay, both gate queues and the
                                  label flips each round-trip their committed
                                  file byte for byte.
  classic-id-overlay-pure.ts      The join (`joinOverlayCandidates`, which
    (+ test)                      reads no evidence: each designation's
                                  reach, with the overlay and the route
                                  counts its projections), the binding gate
                                  and its counts. The gate itself — evidence,
                                  thresholds, `weighBinding` — is
                                  ../membership/binding/'s; this module
                                  imports it. Pure.
  cross-index-source.ts           CROSS_INDEX — IV/27A as every consumer
                                  reads it, declared: the
                                  frozen table with
                                  cross_index_corrections.tsv applied
                                  (README.md#one-designation-two-hd-numbers). Four
                                  call sites take it — this build, the
                                  naming ladder's IV/27A tier, ../naming/'s
                                  Bayer union and ../spine/primaries-tables.ts
                                  — so no reader can miss a correction.
  parity-ledger.test.ts           The swap parity ledger's committed gates:
                                  route-disagreement review join, the
                                  canonical-key audit of the label delta and
                                  the derived-only moves against the SID
                                  ledger + bridges, and the
                                  V/50 HD-less out-of-scope pin
                                  (../spine/README.md#the-swap-parity-ledger).
                                  Also two ratchets on numbers that
                                  reach no record: the withheld-sibling-HD one
                                  (label-merge/README.md#a-withheld-number-attaches-to-no-record-and-that-is-the-answer)
                                  and the override-freed
                                  one (label-merge/README.md#what-a-freed-number-costs).
  classic-id-overlay-expected.json
                                  Pinned count snapshot. Refresh with
                                  --update-snapshots.
  classic-id-overlay-expected-json.ts
                                  CLASSIC_ID_OVERLAY_COUNTS, its declaration
                                  (../../util/sources/README.md#a-snapshot).
```

## Join routes

```
hd        IV/25 hd → tyc → gaia_dr3_tyc_xmatch → source_id      (primary)
hr        V/50 hr → hd → the hd route
bayer     IV/27A hd → the hd route, else its own hip → hip walk
flamsteed same as bayer
hip       gaia_dr3_hip_xmatch, plus CNS5's own hip column
gj        CNS5's EDR3 source_id, else its hip → hip walk
```

**HD routes entirely through TYC.** Every HD-bearing AT-HYG row also carries a
TYC (audit 2026-07-27), so the HIP route is a cross-check: on a disagreement
the HD route keeps the label and the row queues (`data/classic-ids/README.md`).

**Every route above is an unvetted best-neighbour walk, so the assembled
overlay is then gated** — `applyBindingGate` weighs each row through
`weighBinding`, the membership derivation's own gates, and drops any row whose
source_id is not the star its designations name (426 rows today). It runs BEFORE the counts, so
every `overlay*` count and `hdOnMultipleSources` describe the artifact while
the route counters above stay pre-gate and keep describing upstream
reachability. Rationale, the two canonical cases, and the bound on the
gate's reach: [The binding gate](/data/classic-ids/README.md#the-binding-gate).

### The gate's evidence has to be pulled

The magnitude check compares a candidate's `phot_g_mean_mag` against the row's
printed V, taken in **the V cascade's own tier order** — Hipparcos on the
brightest of the row's HIPs, else Tycho-2's `VT − 0.090(BT − VT)` on the Tycho
entries IV/25 routes to this source, else Gliese on its GJ cells
([The V cascade](../photometry/README.md#the-v-cascade)). One walk, `printedV`, serves the V cascade and both binding gates over one
`printedVLookups` bundle — a loose callback per tier is how a call site
supplies part of the evidence — because
[§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) says the label
side and the record side must not drift on what counts as a bad binding — and
until the lower two tiers landed here they drifted on evidence *reach*, with
the label gate weighing 99,799 rows against the derivation's whole spine.

The `G` comes from `data/gaia/gaia_dr3_astrometry.tsv`, and **`gMagOf`
returning null is not a rejection — it is a pass.** So a candidate the
astrometry pull does not cover is not merely unvetted, it is silently
accepted.

Candidates are not spine rows. A route resolves a designation to whatever
source a cross-walk names, and the gate exists precisely because that source
is often not the star, so the request has to carry them explicitly:
[The request is a union](../astrometry-request/README.md#the-request-is-a-union-and-why-that-is-not-a-compromise).

`gateRejectedMag` measures the difference directly, and it is the count to
watch if this request ever changes again. Today the union pulls evidence for
every candidate and the queue reads **426** rows
([The binding gate](/data/classic-ids/README.md#the-binding-gate)); a membership-column-only
request drops `gateRejectedMag` to **0**, every candidate unvettable and
silently accepted. `reason` is the first gate that fired, so the two reason
counts trade rows without any binding changing verdict.

**The sibling-letter arm keys on a HIP and the magnitude arm does not**, so
widening the V evidence widened only the second: `gateRejectedMag` went
218 → 410 and `gateRejectedSibling` held. That arm passes the source the row's
HIP measured, as the derivation's does
([A HIP on neither component is the system's](../membership/binding/README.md#a-hip-on-neither-component-is-the-systems)),
so this build reads HIP2's positions beside the astrometry pull. A row with no
HIP passes `null` to `weighBinding`, as the record side does, and the sibling
arm reads `null` as nothing to key on; any number, `0` included, is looked up
as a HIP and can reach the system-primary fallback.

**Two checks say whether the evidence actually arrived**, because a missing `G`
is a pass either way and only one of the causes is fixable:

| Check | Today | Meaning |
|---|---|---|
| `classic-ids.unweighed-no-pulled-row` rows | **none**: a lineage invariant fails the build naming each designation row ([Invariants](../lineage/README.md#invariants)) | gateable sources the pull returned no row for — the request under-covering its candidates; the fault the union exists to prevent. |
| `gateSkippedNullGMag` | <!-- count:classic-id-overlay/gateSkippedNullGMag -->112<!-- /count --> | rows Gaia has, with `phot_g_mean_mag` null. Silently accepted too, and no request can supply it — the residual the gate's reach does not cover. |

`gateableVia` partitions the rows the gate could weigh by which tier supplied
their V — **printed_hip <!-- count:classic-id-overlay/gateableVia.printed_hip -->99,799<!-- /count --> · tycho2 <!-- count:classic-id-overlay/gateableVia.tycho2 -->254,135<!-- /count --> · gliese <!-- count:classic-id-overlay/gateableVia.gliese -->1,053<!-- /count -->** — and
`gateSkippedNoPrintedV` is what is left: **<!-- count:classic-id-overlay/gateSkippedNoPrintedV -->2,738<!-- /count -->** rows no printed tier reaches
at all, whether or not the sibling arm then refused them, so the partition
always sums to the rows weighed. None of them carries a HIP, so that arm has
nothing to key on there today. The request reads the same join and the same
walk (`magnitudeWeighableSourceIds`), so it and the gate agree by construction
and the invariant holds with no exceptions.
The membership derivation runs the same checks on the record side through the
same `weighBinding` call, with its own candidate contribution to the
request and its own zero-pin ([The candidates have to be in the astrometry pull](../membership/binding/README.md#the-candidates-have-to-be-in-the-astrometry-pull)).

**An ambiguous designation attaches to every matching record** ([§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia)) —
`buildClassicIdOverlay` never picks a winner, so overlay cells are
`|`-separated lists and `sourcesWithMultipleHd` / `hdOnMultipleSources`
are pinned counts rather than assertions of uniqueness. Search dispatch
resolving to the brightest, and SID allocation keying no row off such a
designation, are the consumer's job.

The TYC cross-walk is 2.5 M rows for a ~350 k-row join, so
`GAIA_TYC_XMATCH` (`../parse/gaia-tyc-xmatch-source.ts`) streams it line-by-line
and takes a keep-set of the Tycho ids IV/25 actually mentions. Reading it
as one string peaks near a gigabyte alongside the join's own maps.

## Classic-ID lineage

`build:classic-ids` is the lineage stage `classic-ids`, first in pipeline
order (`classic-id-lineage-pure.ts`; the contract is
[Record lineage](../lineage/README.md)). No record exists yet when it runs,
so its rows are keyed on the **designation**, each on the catalogue row that
states it:

| Designation | Key | One row per |
|---|---|---|
| HD | its IV/25 entry with the lowest Tycho-2 id in string order (`iv25:<tyc>`); the others are evidence | HD number |
| HIP | Gaia's HIP cross-match (`gaia-dr3-hip:<hip>`), the table HIP enters this stage from | cross-match entry |
| Bayer, Flamsteed | IV/27A (`iv27a:<hd>`) | designation |
| HR | V/50 (`v50:<hr>`) | HR number |
| GJ | CNS5 (`cns5:<cns5 id>`) | CNS5 row |

Each designation row says where its route took it: `<kind>[.<route>].bound`
with the sources the gate kept (`source_ids`, every one where an HD reaches
several), `.gated` where the gate refused every source it reached, or
`.no-source` (`hr.no-hd` where V/50 prints no HD) — so a designation no
route reaches, Sirius's HD 48915 among the stars too bright for Gaia, has a
row of its own. Params carry the designation in trace's form (`hd:128621`)
and the cells its route read. A source the gate refused gets one `refused`
row (`gate-mag` / `gate-sibling`: `source_id`, `via`, the designation that
reached it with its `kind`, then the gate's facts, membership's
refused-binding shape) for every designation reaching it, under that
designation's key — which can state two designations (197 IV/25 Tycho-2 ids
carry two HDs), so the row names its own. Each
IV/27A row whose HIP resolves gets a `route.agree`, `route.disagree` or
`route.hip-only` row. A source the astrometry pull holds no row for gets an
`unweighed-no-pulled-row` row the same way, which `CLASSIC_ID_INVARIANTS`
fails the build on ([The gate's evidence has to be pulled](#the-gates-evidence-has-to-be-pulled)).

**The two gate queues are views of these rows, and nothing else writes
them**: `rejectedBindingsView` groups the refused rows by source and names
each by the designations its refused rows carry; `routeDisagreementsView` is the
`route.disagree` rows. Both regenerate byte-identical and stay under CI's
regenerate-and-diff; `hd_hip_route_disagreements_review.tsv` stays
hand-curated.

Measured 2026-11-14: 476,336 rows, 9.3 MB gzipped, 0.6 s with no
baseline and 4.1 s when the baseline verdict re-hashes the merge-base's
inputs (2.2 s of it); `CLASSIC_ID_LINEAGE_BUDGET` pins 9.8 MB and 10 s.

## One designation, two HD numbers

IV/27A gives one Bayer or Flamsteed designation to several HD numbers on **75
Bayer and 110 Flamsteed** designation groups, and nearly all of them are a
close pair whose components the survey photographed separately. That is not a
defect: the naming ladder appends the component letter, so 40 Eri B, χ Aql B
and β Lyr B compose distinct labels from their primaries'
([Two callers, one composer](/src/catalog-format/naming/README.md#two-callers-one-composer)).

The defect is the pair IV/27A joins that is **not one system**, where no
component letter exists to tell the two apart and both records compose the
identical label. `data/classic-ids/cross_index_corrections.tsv` is where
review says so, keyed on the HD whose row leaves the table and naming the HD
the designation belongs to; `CROSS_INDEX` applies it, so the join, the
naming ladder's IV/27A tier (`designationConstellation`), its Bayer union and the
primaries audit all read the corrected table. Two rows today (23 Ori and
104 Aqr), each backed by V/50 membership, SIMBAD's own identification and the
two stars' distances, and each removing one row of
`../naming/naming-duplicates.tsv`.

`applyCrossIndexCorrections` hard-fails on a correction that would do nothing
(the `hd` states no designation) or would orphan one (`belongs_to` does not
state the identical cells), because a curated file that silently does nothing
is worse than none — the same discipline [Correcting a merge decision](../membership/spine-corrections/README.md#correcting-a-merge-decision)
states for spine corrections.

**A mechanical discriminator was measured and NOT adopted.** Of the 185 groups,
41 have exactly one member V/50 carries an HR for, and on every one of those 41
SIMBAD agrees that member is the star the designation names (checked live,
2026-09-09 — the HR-bearing HD resolves to the bare designation or to its A
component, the others to a lettered component or to a different object). But
stripping the designation from the other members would take it off 11 genuine
lettered components that display it correctly today, so the rule buys nothing
the composer does not already do and costs real labels. `stellata-3bsf.43`'s
own proposal — *exactly one member carries a HIP* — is **refuted** rather than
merely narrow: on ε Boo it fires and picks the wrong star, because IV/27A gives
HIP 72105 to HD 129988 (ε Boo B) while SIMBAD, V/50 and the record's own
`proper` cell all put the designation on HD 129989 (Izar).

## Crossed HD numbers

On a Tycho-2 pair IV/25 sometimes gives each entry the other's HD: measured
2026-11-17 against SIMBAD's TYC → HD pull, 64 pairs swap mutually and 97 more
entries carry an HD SIMBAD gives elsewhere. SIMBAD can be the one crossed too.
`data/classic-ids/tyc2_hd_corrections.tsv` states the HD each settled entry
carries and the `authority` that settles it, and both catalogues read it:
`TYC2_HD` corrects IV/25 (`applyTyc2HdCorrections`), so the overlay join, the
primaries tables, the Tycho-2 request and the origin keys all read the
corrected table, and `SIMBAD_TYC_HD` corrects SIMBAD's pull
(`applySimbadTycHdCorrections`), so the pair rule's SIMBAD check does. A
catalogue that already prints the stated HD, or prints none for the entry,
stands. Each loader hard-fails where the catalogue prints several HDs for the
entry and none is the stated one, and on a set that is not a permutation of
the HDs it re-points: a correction exchanges numbers between that catalogue's
own rows and never mints or drops one. `classic-ids-parse.test.ts` checks every
row against its authority — `simbad`: SIMBAD's pull names the HD;
`bsc5_wgsn`: the entry HIP2's position puts the pair's HIP on carries the HD
V/50 pairs with the HR the IAU WGSN gives that HIP, and its partner the
other — and that every row corrects at least one catalogue.

**Where IV/25 and SIMBAD swap a pair's two HDs, the order of witnesses
decides** ([Testing a proposed identifier rule](../../../docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)).
Over the 16 HIP pairs whose two catalogues each give both entries one HD and
swap them, the measurement decides five: V/50's magnitude and ADS component
letter against each entry's `VT` back SIMBAD on all five and IV/25 on none.
The other eleven print one combined magnitude or differ by under ~0.15 mag,
so brightness is silent. On one of them the IAU's own record speaks: γ Ari,
where the WGSN names Mesarthim HIP 8832 / HR 546 and V/50 pairs HR 546 with
HD 11502, so SIMBAD is the crossed catalogue and the `bsc5_wgsn` rows correct
it. Checked 2026-12-13 over all sixteen, no other pair has the IAU's record
against SIMBAD; on 65 Psc, ε Ari and τ Oph IV/27A's HIP link gives the HIP the
other HD while the IAU NEC's component letters agree with SIMBAD. The other
ten keep SIMBAD's lettering by the owner's ruling of 2026-12-09; nothing
decides between the two catalogues, so their identifiers ship as they are and
each pair is an undecided row in the catalogue invariants' identifier rule
([rule 3](../validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend))
until a measurement settles it. I/239's HD for the HIP is no witness here ([I/239's HD for a HIP is not a fourth opinion](../simbad/README.md#which-witness-decides-a-close-pairs-hd)).

Six pairs today. HD 83231 / HD 83232 (`7167-1508-1` / `7167-716-1`): without
it the HIP 47108 record that HIP2's position puts on `7167-1508-1` takes over
the entry IV/25 calls HD 83232, and HD 83232 ships on no star. HD 62153 /
HD 62154 (CD-73 375, `9191-1378-2` / `9191-1378-1`): without it the HIP 36914
record on `9191-1378-2` ships HD 62154, and both stars compose the Gould
designation 15 G. Vol. γ Ari (HD 11502 / 11503), HD 48766 / 48767, π Aql
(HD 187259 / 187260) and HD 224635 / 224636: Gaia and HIP2 put each HIP on
the entry that, once corrected, carries the record's own HD. Corrected, the
pair rule's ordinary move carries the record onto that star and the label
merge gives it the entry's own HD and HR; the vacated entry is admitted as a
record of its own
([Applying the pair rule](../membership/merge-derivation/README.md#applying-the-pair-rule)).
On γ Ari it is SIMBAD that is corrected, and the record keeps HD 11502 /
HR 546 on Mesarthim's star; HD 48766 / 48767 is among the ten nothing
decides, rule 3's undecided rows; π Aql and HD 224635 / 224636 are among the
five brightness decides. The coded rule for the whole class, which would retire this file, is `stellata-hooj.46.4`.

## Counts and the parity measurement

`classic-id-overlay-expected.json` pins the counts through the same
`compareCountSnapshot` / `UPDATE_SNAPSHOTS` machinery
`build:catalog` uses (`../stages/catalog-emission.ts`; `snapshotCheck` in
`../../util/snapshot-check.ts`), staged
([The staged snapshot](../../util/counts/README.md#the-staged-snapshot)).
Stage `classic-ids` is the stage's lines folded per live code
([Counts fold from lineage](../lineage/README.md#counts-fold-from-lineage)):
where each designation went, the HIP-route agree / disagree / HIP-only split,
and the gate's refusals per designation key. `classic-ids-derived` holds
what no row decides, in three groups:

- **Input + route sizes** — upstream row counts and how many Tycho ids
  resolve. Pre-gate.
- **Overlay sizes** — rows, and per-identifier how many sources carry
  each designation, plus the multi-valued cardinalities. Post-gate.
- **`gate*`** — sources dropped per gate, `gateableVia` per printed tier, and
  `gateSkippedNoPrintedV`, the population no tier reaches and so unvettable.
  That last one is the count to watch alongside `../membership/`'s
  `membership.overlay.bright.no-entry` — <!-- count:membership-manifest/membership.overlay.bright.no-entry -->114<!-- /count --> rows the printed-V cascade puts
  at V <= 3 with no overlay row, against <!-- count:membership-manifest/membership.overlay.bright.entry -->64<!-- /count --> with one — which is where the known-unfixed mis-bindings live.

The merge's own counts are [What the merge compares values on](label-merge/README.md#what-the-merge-compares-values-on).

### The GJ fold stops at the component

`gj_comp` states a system's letters **combined** — Gl 423 is one entry reading
`ABCD` — so the exact `number+comp` key reaches no record, whose own cell names
a single component. Each letter therefore aliases onto its row, and an alias
never displaces a row that names that component outright.

**The fold stops there: no bare number is written from a component row.** What
this index carries is a position, a proper motion and a parallax as one bundle,
and the first two belong to one component. The tier below `cns5` in both the
direction cascade and the PM rescue is SIMBAD, which resolves per object — so
answering a bare `Gl 1294` with whichever component CNS5 lists first would
substitute a sibling's measurement for the star's own, from a *higher* tier.

The exposure is not hypothetical: **278 bare GJ numbers in the committed slice
are claimed by two or more rows**, 45 of them stating parallaxes more than 1%
apart (worst GJ 428, 17.4%), and on 102 the first row listed carries a wider
error bar than a sibling on the same number. GJ 1294 is the shape — component A
at 65.24 ± 1.76 mas against component B at 58.99 ± 0.02, which is 15.33 pc
against 16.95. **38 spine rows** carry a bare `gl` cell that such a fold would
reach.

```
awk -F'\t' 'NR>1 && $10!="" {gj=$2; sub(/\.0$/,"",gj); n[gj]++}
  END{for(k in n) if(n[k]>1) c++; print c+0}' data/classic-ids/cns5.tsv
```

Where lending a bound sibling's parallax IS right, the cascade has a tier for
it — `pair_member_parallax`, at the bottom, gated on anchor-grade fit quality
(`../distance/parallax/README.md`) rather than on file order.

V/70A's index *does* fold to the bare number
([The join key](/data/gliese/README.md#the-join-key)), and the asymmetry is deliberate: a V
read off a system entry is a blend that advertises itself as one
(`vTierIsSystemBlend`), and a parallax off it is a distance the components
share. Neither is true of a position.
