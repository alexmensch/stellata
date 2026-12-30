# Classic-designation cross indexes

The frozen CDS tables that carry HD / HR / Bayer / Flamsteed / GJ
designations, the source_id-keyed overlay joined out of them, and the review
queues the merge onto the catalogue's records produces. This is the identifier
half of the AT-HYG retirement — [§ 2](/docs/catalog-driver.md#2-identifier-sources--frozen-cds-files-not-live-simbad) decides the
sources, [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) the HD→Gaia route and the ambiguity / precedence policy.

```
tyc2_hd.tsv                        ~7.4 MB, LFS. HD ↔ Tycho-2 (353,527 rows;
                                   every consumer reads it through TYC2_HD,
                                   with the corrections below applied).
tyc2_hd_corrections.tsv            Hand-curated. The HD each settled entry
                                   of a Tycho-2 pair carries, with its
                                   authority; IV/25 and SIMBAD's TYC → HD
                                   pull are both read corrected by it;
                                   forty rows: twelve pairs, one entry
                                   IV/25 leaves out, and fifteen numbers
                                   it prints on the pair's other star
                                   (/scripts/catalog/classic-ids/crossed-hd/README.md#crossed-hd-numbers).
cross_index.tsv                    ~94 KB, LFS. Bayer / Flamsteed ↔ HD/HR/HIP
                                   (3,690 rows; 3,688 after the corrections
                                   below, which every consumer reads through
                                   CROSS_INDEX).
cross_index_corrections.tsv        Hand-curated. Two rows; IV/27A rows whose
                                   designation names a star the row is not
                                   (/scripts/catalog/classic-ids/README.md#one-designation-two-hd-numbers).
bsc5.tsv                           ~136 KB, LFS. HR ↔ HD (9,110 rows).
cns5.tsv                           ~953 KB, LFS. GJ ↔ Gaia EDR3 ↔ HIP,
                                   plus the astrometry re-slice —
                                   position + its own epoch, parallax,
                                   PM, each with its bibcode
                                   (5,909 rows).
classic_id_overlay.tsv             ~11 MB, LFS. Pipeline-derived: every
                                   designation above keyed on Gaia DR3
                                   source_id (357,265 rows, post-gate).
hd_hip_route_disagreements.tsv     18 rows. Pipeline-derived review queue
                                   (README.md#classic_id_overlaytsv--the-derived-overlay),
                                   a view of build:classic-ids' lineage
                                   (/scripts/catalog/classic-ids/README.md#classic-id-lineage).
hd_hip_route_disagreements_review.tsv
                                   Hand-curated dispositions for the queue,
                                   joined row-for-row by
                                   scripts/catalog/classic-ids/
                                   parity-ledger.test.ts — a re-pull that
                                   grows the queue fails until reviewed.
rejected_bindings.tsv              Pipeline-derived review queue —
                                   the bindings the gate dropped
                                   (README.md#the-binding-gate), a view
                                   of the same lineage.
label_flips.tsv                    Pipeline-derived, and by
                                   `build:membership` rather than by this
                                   folder's build — that is where the merge
                                   runs. EVERY departure the merge makes from
                                   the spine's labels, with a disposition
                                   each — the parity ledger
                                   `/docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change` requires;
                                   the derived-only fills, moves and GJ renumberings applied
                                   after the merge are lineage rows instead
                                   (/scripts/catalog/membership/merge-derivation/README.md#settling-a-derived-only-cell).
classic_id_overrides.tsv           Hand-curated. The escape
                                   hatch for a CDS join review finds wrong
                                   (/scripts/catalog/classic-ids/label-merge/README.md#curated-overrides-and-what-does-not-belong-in-them).
```

## Provenance

Every table is a whole-table column slice pulled from VizieR by
`scripts/refresh/vizier/refresh-classic-ids.ts` (`pnpm run refresh:classic-ids`):
CDS, or the CfA mirror when CDS is unreachable, named in the stamp's
`answeredBy` (`data/stamps/refresh-classic-ids.json`). Verified against
VizieR 2026-07-28; re-pulled from CfA 2026-11-15. Cite the paper per
table. Licences, by [each table's origin](/data/README.md#licences-of-catalogue-tables):

- **`IV/25`**: *A&A* 2002, not open access: publisher's copyright.
- **`IV/27A`**: Institute of Astronomy, Russian Academy of Sciences; no
  licence stated.
- **`V/50`**: Astronomical Data Center, NASA; no licence stated.
- **`J/A+A/670/A19`**: CC BY 4.0, on the
  article ([Golovin 2023](/data/papers/index.md#golovin2023)) and on
  [GAVO's copy of the table](https://dc.g-vo.org/cns5/q/cone/info).

The tables:

- **`tyc2_hd.tsv`** ← VizieR `IV/25/tyc2_hd`.
  [Fabricius 2002a](/data/papers/index.md#fabricius2002a) — the HD identifications for Tycho-2.
  Columns `tyc1`/`tyc2`/`tyc3` stay as three upstream integers; the
  `"1-381-1"` key the Gaia best-neighbour cross-walks use is composed at
  parse time, so the committed file remains a faithful slice. `n_hd` /
  `n_tyc` are the upstream ambiguity flags (394 rows with `n_hd` > 1,
  16 with `n_tyc` > 1).
- **`cross_index.tsv`** ← VizieR `IV/27A/catalog`. [Kostjuk 2002](/data/papers/index.md#kostjuk2002) —
  the HD-DM-GC-HR-HIP-Bayer-Flamsteed cross index. The whole table is
  3,690 rows, every one Bayer- or Flamsteed-bearing (HR 8832 is absent) —
  a cross index for those designations, with no larger slice behind it;
  HR routes via `bsc5.tsv`, HD via `tyc2_hd.tsv`. 2,185 rows carry a Bayer
  letter, 2,757 a Flamsteed number — 119 Flamsteed numbers the spine
  carries are not among them (`data/membership/README.md`). Two of those
  rows leave the table as curated corrections (the file list above), so
  consumers see <!-- count:wgsn/iv27aBayerCells -->2,183<!-- /count --> Bayer and 2,755 Flamsteed cells.
  `bayer` is IV/27A's own lowercase three-letter form
  (`alf`, `kap`), **not** AT-HYG's (`Alp`) — and neither is canonical:
  [§ 4](/docs/star-naming.md#4-canonical-designation-forms) stores the Unicode glyph, sourced from the
  IAU WGSN naked-eye catalogue, and demotes this table to the V > 6.5
  tail; both ASCII conventions are normaliser inputs there. <!-- count:wgsn/iv27aVariableRejected -->134<!-- /count --> of
  these cells are GCVS-style variable designations (`R And`, `RZ Cas`,
  `V380 Cyg`), not Bayer letters, and the ladder rejects them from the
  Bayer tier. `cst` is the
  constellation the Bayer / Flamsteed designation belongs to — never the
  IAU-positional constellation the catalogue assigns per record
  ([§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)).
- **`bsc5.tsv`** ← VizieR `V/50/catalog`. [Hoffleit 1991](/data/papers/index.md#hoffleit1991),
  Bright Star Catalogue 5th revised ed. Supplies HR ↔ HD (9,096 of <!-- count:classic-id-overlay/bsc5Rows -->9,110<!-- /count --> rows
  carry an HD; the 14 HD-less entries are non-stellar — by the table's own
  names novae/SNe, four clusters and M 31, though the ReadMe (l. 35–37)
  calls all 14 "novae or extragalactic objects" — so none needs a route and no record carries one,
  both pinned by `scripts/catalog/classic-ids/parity-ledger.test.ts`).
  `name` is the BSC's own designation string (`"3Alp Lyr"`); `build:wgsn`
  reads its Bayer field as the last tail of the naming authority's Bayer
  union ([The union policy](/scripts/catalog/naming/README.md#the-union-policy)).
- **`cns5.tsv`** ← VizieR `J/A+A/670/A19/cns5`, the 2023-12-13 corrected
  version. [Golovin 2023](/data/papers/index.md#golovin2023) —
  the fifth Catalogue of Nearby Stars. Carries
  GJ ↔ Gaia EDR3 source_id ↔ HIP directly plus component letters, which
  is why it beats hand-rolling [Gliese 1991](/data/papers/index.md#gliese1991) from V/70A (CNS3, which [`data/gliese/`](../gliese/README.md) ingests for its
  photometry, not as a cross index).
  The corrected table holds <!-- count:classic-id-overlay/cns5Rows -->5,909<!-- /count --> rows (the paper counts 5,931 objects);
  5,237 carry an EDR3 source_id; 1,581 a HIP. **CNS5 is
  volume-limited to 25 pc** — see [Coverage](#coverage--the-overlay-is-a-union-term-not-the-label-authority).

### The astrometry re-slice

The slice was widened with CNS5's own astrometry ([§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)
routes the GJ-keyed no-Gaia cohort here): `ra_deg`/`de_deg`,
`pos_epoch`, `plx_mas` + `e_plx_mas`, `pm_ra`/`pm_de` + errors, and a
bibcode per quantity. Upstream publishes one proper-motion reference
(`r_pmRA`, whose own description reads *"Source of the proper motion"*)
covering both components, so `pm_bibcode` is not a dropped `r_pmDE`.

**`pm_bibcode` is load-bearing, not provenance decoration.** **5,139** of the
5,908 motions cite Gaia EDR3 (`2020yCat.1350....0G`) and 9 more DR2, so CNS5
is largely Gaia republished and a consumer taking its PM on a row Gaia refused
to fit five parameters to would be re-admitting Gaia's own withheld value.
`scripts/catalog/distance/pm-rescue/` reads the bibcode for exactly that gate;
`parseCns5Tsv` drops an unbibcoded motion whole, position intact. Every
committed row carries one, so that drop guards a re-pull rather than this
file.

**`RAJ2000` upstream names the FRAME, not the position epoch** — that is
`pos_epoch`, and it is per row. **Treat it as a continuous value, not an
enumeration**: it spans 1991.25–2017.97 across **72 distinct values**. The
five commonest are 2016.0 (5,244 rows), 2000.0 (406), 1991.25 (138),
2015.5 (36) and 2016.55 (3); the remaining **82 rows** sit in a long tail
of 67 further values (2017.42, 2016.53, 2016.19, …). A consumer
propagating everything from 2000.0 would double-count sixteen years of
proper motion on the Gaia-sourced majority; one that switches on the five
commonest values mishandles the 82.

`cns5=0` is the Sun, whose position/parallax/PM cells are all empty.

## `classic_id_overlay.tsv` — the derived overlay

One row per Gaia DR3 source_id, written by
`scripts/catalog/classic-ids/build-classic-id-overlay.ts`
(`pnpm run build:classic-ids`). Columns:

```
gaia_source_id  hd  hr  hip  gj  bayer  flamsteed
```

- Cells are `|`-separated lists. Nothing is single-valued by
  construction: a designation naming a catalogue granularity rather than
  one object attaches to every matching record (<!-- count:classic-id-overlay/hdOnMultipleSources -->7<!-- /count --> HDs land on >1 source),
  and a record can carry several (<!-- count:classic-id-overlay/sourcesWithMultipleHd -->136<!-- /count --> sources carry >1 HD).
- `gj` is a bare CNS5 number with its component letter appended
  (`551C`). The `Gl` vs `GJ` prefix AT-HYG prints is a display choice and
  is deliberately not baked in here.
- `bayer` / `flamsteed` carry IV/27A's constellation (`alf Lyr`,
  `3 Lyr`).
- Rows are sorted by numeric source_id (ids exceed 2^53, so the sort is
  BigInt, matching the astrometry request files).

`hd_hip_route_disagreements.tsv` enumerates the <!-- count:classic-id-overlay/classic-ids.route.disagree -->18<!-- /count --> IV/27A rows whose
HD→TYC→source_id and HIP→source_id routes land on different sources
(every pair differs only in its low digits — resolved close pairs where
the two walks pick different components). The HD route is the authority;
these are a review queue for the parity ledger, not a mechanical
resolution. All <!-- count:classic-id-overlay/classic-ids.route.disagree -->18<!-- /count --> are disposed `no-identity-event` in
`hd_hip_route_disagreements_review.tsv`: in every row one spine record
holds both designations, so the disagreement is over which component's
source the walks bound, never over which record the star is
([The swap parity ledger](/scripts/catalog/spine/README.md#the-swap-parity-ledger)).

## The binding gate

Both cross-walks the join routes through are **unvetted best-neighbour
tables**. Gaia's 5p fit fails on saturated stars, so a bright star's TYC or
HIP can land on a resolvable companion or a background source — and the
overlay would then assert that star's classic designations on a source that
is not the star. `applyBindingGate`
(`scripts/catalog/classic-ids/classic-id-overlay-pure.ts`) runs the SAME
`weighBinding` gates the membership derivation binds every record through,
so the two cannot drift on what counts as a bad binding:

- **G − V > 1.0 mag** (`GAIA_BINDING_G_MINUS_V_REJECT_MAG`) — <!-- count:classic-id-overlay/gateRejectedMag -->410<!-- /count --> rows. The
  canonical case is the G = 20.95 background source beside α Cen B, which
  carried HD 128621 · HR 5460 · HIP 71681 · `alf Cen`.
- **Sibling-letter attribution** (SIMBAD WDS cross-IDs) — <!-- count:classic-id-overlay/gateRejectedSibling -->16<!-- /count --> rows. Catches
  the similar-brightness sibling that slips the magnitude gate: HD 70492 B's
  source carried HD 70492 · HIP 41098. It keys on a HIP, so it reaches only
  HIP-bearing rows however far the magnitude arm's evidence widens. It passes
  the one source Gaia's HIP cross-match and HIP2's own position both name,
  whatever letter SIMBAD gives it: HIP 19464 keeps HD 283432. The
  membership derivation can rescue a row this gate would leave unbound; the
  overlay, which weighs each source alone, cannot
  ([A component designation rescues a row the sibling gate leaves unbound](/scripts/catalog/membership/binding/README.md#both-gates-weigh-every-candidate)).

The two counts trade rows as G coverage changes — `reason` is the first gate
that fired — so their sum, **426**, is the queue's size
([The gate's evidence has to be pulled](/scripts/catalog/classic-ids/README.md#the-gates-evidence-has-to-be-pulled)).

A firing gate drops the **whole row**, not just its `hip` cell: if the source
is not the star then every designation keyed on it is misattributed, and the
labels ride the inherited spine exactly as they do for a record the build
scrubs. The dropped bindings are enumerated in `rejected_bindings.tsv`, one row
per refused source, grouped from the lineage's refused rows
([Classic-ID lineage](/scripts/catalog/classic-ids/README.md#classic-id-lineage))
(`gaia_source_id`, `hip`, `v_mag`, `v_via`, `g_mag`, `reason`, `designations`;
a blank `hip` is a row no HIP reaches at all, a blank `designations` means the
HIP was the row's only label, a blank `g_mag` means the sibling gate fired
without needing one, and a blank `v_mag` / `v_via` is a sibling refusal of a
row no printed tier reaches). `v_via` says which printed tier the rejection rests on —
218 printed_hip · 165 tycho2 · 27 gliese on the magnitude arm.

The HD/HIP route cross-check above cannot substitute for this. Both walks
routinely land on the *same* wrong source, so α Cen B counted among the <!-- count:classic-id-overlay/classic-ids.route.agree -->2,639<!-- /count -->
route agreements, not the <!-- count:classic-id-overlay/classic-ids.route.disagree -->18<!-- /count --> disagreements.

**The gate reads the V cascade's three printed tiers**, keyed on designations
the overlay row itself carries — deliberately not on AT-HYG, which the overlay
has to outlive. `gateableVia` partitions what it reaches: **printed_hip <!-- count:classic-id-overlay/gateableVia.printed_hip -->99,799<!-- /count -->**
(`data/hipparcos/hip_main_vmag.tsv`), **tycho2 <!-- count:classic-id-overlay/gateableVia.tycho2 -->254,135<!-- /count -->** (`VT − 0.090(BT − VT)`
on a TYC that IV/25 routes to that very source), **gliese <!-- count:classic-id-overlay/gateableVia.gliese -->1,053<!-- /count -->**. Only
`gateSkippedNoPrintedV` — **<!-- count:classic-id-overlay/gateSkippedNoPrintedV -->2,737<!-- /count -->** rows — has no V to hold G against;
the sibling arm, which keys on a HIP, still weighs it, as it does on the
record side.

**The two lower tiers are the whole difference between the gates.** Reading
Hipparcos alone left 257,926 rows unvettable and the label side accepting
bindings the record side refused; 254,135 of them turned out to be one
magnitude comparison away, and taking that comparison caught **192 more
mis-bindings** (`gateRejectedMag` 218 → 410). One helper serves both sides so
they cannot drift again ([The gate's evidence has to be pulled](/scripts/catalog/classic-ids/README.md#the-gates-evidence-has-to-be-pulled)),
and widening the gate meant widening the astrometry
request by 295 ids and re-pulling, so that no source the gate weighs is
missing from the pull (`classic-ids.unweighed-no-pulled-row`, a lineage invariant).

**Ask the Gliese arm through `lookupGliese`**
(`scripts/catalog/gliese-parse.ts`), not by the printed name: V/70A numbers the
GJ 3xxx/4xxx supplement `NN nnnn` and letters a blend row's components
together, so a prefix match on `Gl`/`GJ` alone misses the population that tier
exists for — it reads the arm at 240 and reports 813 rows unreachable that are
not. Adjudicating the mis-bindings the widened gate finds is still the spine's
own identity work (`stellata-3bsf.4`); what it already bought is seven records
that were parked `refused_no_defensible_parallax` because a mis-binding made
their SIMBAD parallax read as a laundered Gaia value, and now ship on their own
evidence.

## Coverage — the overlay is a union term, not the label authority

Against the inherited spine's <!-- count:inherited-spine/rows -->313,257<!-- /count --> rows — the
membership term itself, so these are the records the labels actually land on.
Coverage is the label merge's own routing (counts pinned in
`scripts/catalog/membership/membership-manifest-expected.json`): `keyed` is
every spine row carrying the identifier, `reproduces` the subset the overlay
confirms. The remainder is the overlay disagreeing (a flip, [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) precedence) or
asserting nothing:

| Identifier | Spine rows keyed | Overlay reproduces | | Flips |
|---|---|---|---|---|
| hd | <!-- count:inherited-spine/nonEmpty.hd -->293,328<!-- /count --> | <!-- count:membership-manifest/labelAgree.hd -->280,513<!-- /count --> | 95.6% | <!-- count:membership-manifest/membership.label.overlay-wins.hd -->36<!-- /count --> |
| hip | <!-- count:inherited-spine/nonEmpty.hip -->117,652<!-- /count --> | <!-- count:membership-manifest/labelAgree.hip -->99,192<!-- /count --> | 84.3% | <!-- count:membership-manifest/membership.label.overlay-wins.hip -->0<!-- /count --> |
| hr | <!-- count:inherited-spine/nonEmpty.hr -->9,013<!-- /count --> | <!-- count:membership-manifest/labelAgree.hr -->7,288<!-- /count --> | 80.9% | <!-- count:membership-manifest/membership.label.overlay-wins.hr -->21<!-- /count --> |
| gl | <!-- count:inherited-spine/nonEmpty.gl -->3,147<!-- /count --> | <!-- count:membership-manifest/labelAgree.gl -->1,843<!-- /count --> | 58.6% | <!-- count:membership-manifest/membership.label.overlay-wins.gl -->79<!-- /count --> |
| flam | <!-- count:inherited-spine/nonEmpty.flam -->2,724<!-- /count --> | <!-- count:membership-manifest/labelAgree.flam -->2,030<!-- /count --> | 74.5% | <!-- count:membership-manifest/membership.label.overlay-wins.flam -->2<!-- /count --> |

Additions the spine had no value for: hd <!-- count:membership-manifest/membership.label.added.hd -->149<!-- /count -->, hr <!-- count:membership-manifest/membership.label.added.hr -->4<!-- /count -->, gl <!-- count:membership-manifest/membership.label.added.gl -->206<!-- /count -->,
flam <!-- count:membership-manifest/membership.label.added.flam -->67<!-- /count -->.

Measured after the merge moved onto the DERIVED binding
([The four sources, in precedence order](/scripts/catalog/membership/binding/README.md#the-four-sources-in-precedence-order)).
Keyed on the
spine's frozen `gaia_source_id` cell the same walk read 41 rows fewer as having
an overlay entry at all, and the `gl` line 31 reproductions lower.

The earlier figures in this section were measured against the AT-HYG CSV's
317,175 rows and read a few points higher on `hd`/`hip`/`hr` (a larger
denominator) and lower on `gl` (the comparison scored CNS5's trailing `.0` as a
disagreement). `bayer` is no longer scored: the two catalogues' spellings
(`alf` vs `Alp`) are the naming ladder's gate, so the merge never touches that
cell.

**<!-- count:membership-manifest/labelNoOverlayEntry -->14,917<!-- /count --> spine rows get no overlay entry at all** — <!-- count:membership-manifest/membership.binding.ships-none -->141<!-- /count --> bind no source, and the
rest bind one that neither best-neighbour walk carries. That population is
concentrated at the bright end exactly as [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)'s bright
tier predicts: **<!-- count:membership-manifest/membership.overlay.bright.no-entry -->114<!-- /count --> rows at V ≤ 3 have no overlay row**, against <!-- count:membership-manifest/membership.overlay.bright.entry -->64<!-- /count --> that do, Vega,
Sirius, Procyon and Betelgeuse among them.
Gaia saturates near G ≈ 3, so the most famous stars in the catalogue are absent
from a source_id-keyed table by construction, not by a join defect.

Three structural bounds behind the shortfalls:

1. **<!-- count:classic-id-overlay/tycUnresolved -->16,631<!-- /count --> of IV/25's <!-- count:classic-id-overlay/tyc2HdDistinctTyc -->353,330<!-- /count --> Tycho ids are absent from
   `gaiadr3.tycho2tdsc_merge_best_neighbour`.** Any HD whose only route
   is one of those TYCs cannot be keyed. AT-HYG assigned a source_id to
   many of them through merge history we cannot replay — the same
   ~12.6k-row finding the design gate measured on the membership side,
   now visible on the label side.
2. **The HIP cross-walk holds <!-- count:classic-id-overlay/hipXmatchEntries -->99,525<!-- /count --> entries against AT-HYG's 117,961
   HIP-bearing rows.** HIP is a designation, so a HIP the walk omits is a
   label the overlay cannot attach.
3. **CNS5's 25 pc volume limit** caps the Gliese label: **91% of the ~1.1k
   `gl` misses sit beyond 25 pc (median 31 pc, p90 89 pc)** while 99% of
   the hits sit inside it. AT-HYG's `gl` column carries GJ numbers from
   the wider Gliese-Jahreiß and NLTT supplements that CNS5 does not
   enumerate.

   These four figures are derived, not pinned — recompute them from
   `classic_id_overlay.tsv` + the spine's `dist` column rather than trusting
   the prose, and correct it here if it has drifted. The pinned
   `labelAgree.gl` / `labelSpineOnly.gl` pair is the only gated number.

`gl`'s flips run high for its size because the comparison scores the COMPONENT
the two sides name, not the bare number: 13 of the <!-- count:membership-manifest/membership.label.overlay-wins.gl -->79<!-- /count --> are a swapped component
letter CNS5 states on its own Gaia-keyed row
([The gl comparison is specificity-aware](/scripts/catalog/classic-ids/label-merge/README.md#the-gl-comparison-is-specificity-aware)).

None of this loses a record or a label: [§ 1](/docs/catalog-driver.md#1-the-driver-model)
defines labels as *overlay + spine backstop*, and the inherited spine
preserves every record's designation set. The measurement's real content
is that the backstop is **load-bearing for 4–42% of each identifier**,
not a rare fallback — which is why the merge is a union and never the overlay
alone, and why the parity gate (`stellata-cns.7`) checks the union.

## Consumed by

`scripts/catalog/classic-ids/build-classic-id-overlay.ts` reads the four frozen
tables plus `data/gaia/gaia_dr3_{tyc,hip}_xmatch.tsv` and the gate's evidence
(`data/gaia/gaia_dr3_astrometry.tsv` for G; the printed V's three tiers,
`data/hipparcos/hip_main_vmag.tsv`, `data/tycho2/tycho2_{main,suppl1}.tsv` and
`data/gliese/gliese_v70a.tsv`; `data/simbad/simbad_wds_xids.tsv` for component
attribution — `scripts/catalog/membership/binding/binding-evidence.ts` loads them). The
evidence files are **required, not optional** — without them the join would key
labels on sources the record build refuses, so a missing one hard-fails rather
than degrading.

`classic_id_overlay.tsv` + `classic_id_overrides.tsv` are then read by
`build:membership`, which runs `mergeClassicIdLabels` and writes
`label_flips.tsv`: the overlay is the manifest's label layer. `cross_index.tsv`
is read by the catalogue build itself (`scripts/catalog/stages/naming-stage.ts`), for IV/27A's `cst` — the only source for
the constellation a Bayer / Flamsteed designation is NAMED for.

## Refresh

`pnpm run refresh:classic-ids` re-pulls all four tables;
`--force` re-pulls when its record is fresh
([Freshness](/scripts/pipeline/README.md#freshness--one-mechanism)).
Then `pnpm run build:classic-ids` regenerates the overlay and
`pnpm run build:membership` regenerates `label_flips.tsv` — CI runs both and
fails on any diff, so artifact and code always land in the same commit. The
classic-side joins are Gaia-DR-independent and never re-pull for a data release
([§ 8](/docs/catalog-driver.md#8-gaia-dr-transitions--what-re-pulls-and-what-never-does)); only the TYC/HIP → source_id hops move.
