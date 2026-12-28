# Multiplicity and double-star cross-matching

Which catalog records are flagged as multiple, how geometric pairs are
inferred, the CCDM double-star cross-match and its optical-double
suppression cascade, and the system distance-coherence pass.

Promotion of companion records into the catalog is a sibling concern —
see `../companions/README.md`.

## Files in this area

```
scripts/catalog/multiplicity/
  hip-ccdm-source.ts              HIP_CCDM, the I/239 CCDM slice declared
                                  (../../util/sources/) as a column table
                                  past VizieR's dash ruling, which
                                  parseHipCcdm groups and the binaries
                                  load stage indexes.
  vizier-rule-pure.ts (+ test)    skipVizierRule: that table past the rule.
                                  A reformatted rule (`=====`) reaches the
                                  readers, whose HIP cell then throws.
  binary-flags-pure.ts (+ test)   Geometric binary inference
                                  (inferBinaries, over mutualPairs), the
                                  FLAG_BINARY_PRIMARY claimants' one
                                  per-group rule (groupPrimaryClaims, which
                                  the geometric, CCDM and renderable claims
                                  run), the optical-double gate CCDM's
                                  consults
                                  (isOpticalDoubleMember, per member),
                                  eclipsing (eclipsingClaims) — and
                                  binaryPrimaries, the one combine
                                  (#binary-primary-claims). Pure.
  multiplicity-stage-pure.ts      MultiplicityCounts, the snapshot's
    (+ test)                      multiplicity count block, which each pass
                                  returns its share of under its snapshot
                                  key (system membership's included,
                                  ../system-membership/README.md#counts);
                                  its log line; and
                                  multiplicityStatuses (#multiplicity-status).
  visual-doubles.ts (+ test)      The CCDM cross-match: parseHipCcdm,
                                  KNOWN_VISUAL_DOUBLES, doublesEvidence (the
                                  two unioned with the gate's context, read
                                  by the wings pass and system membership)
                                  and the tiered optical-double suppression
                                  cascade.
  system-coherence.ts (+ test)    Post-pass forcing one distance per
                                  physical system, so a pair never
                                  straddles two distance layers: the
                                  verdicts, then the move.
  coherence-lineage-pure.ts       The pass as a lineage stage: its reason
    (+ test)                      codes and the serialiser over its
                                  verdicts
                                  (#coherence-lineage).
  anchor-grade-pure.ts            isCoherenceAnchorGrade and its two
                                  thresholds. Pure, and imported by three
                                  folders — the coherence pass here, the
                                  parallax cascade's pair_member tier, and
                                  companion promotion.
```

## Multiplicity status

Each record's `multiplicity_status` byte (offset 96) classifies its
known multiplicity so the hover/info surface can say "this is a
binary" even when no companion renders:

- **`MULTIPLICITY_RESOLVED` (1)** — a resolved multiples.tsv member
  row backs the record. The set is `resolvedMemberIndices` over the one
  pair resolution (`../companions/record-index/README.md`), so it tracks
  the records the binaries pipeline actually addresses — primaries AND
  promoted companions alike.
- **`MULTIPLICITY_UNRESOLVED` (2)** — SIMBAD flags the star as a
  multiple (`otype = '**'` in `data/simbad/simbad_sptype.tsv`, keyed by
  Gaia source_id) but nothing resolves: the spectroscopic-binary
  population invisible to WDS/CCDM/NSS. 64 Vir (HIP 65241, classical
  Am star — the class is ~75% short-period SBs) is the canonical pin.
- **`MULTIPLICITY_SINGLE` (0)** — neither signal; the default.

`multiplicityStatuses` writes the byte and counts
`multiplicityResolved` / `multiplicityUnresolved` in the multiplicity count
block; pinned per-star in `known-stars.test.ts`. The runtime
loader exposes `Catalog.multiplicityStatus` (Uint8Array); the hover
surface consuming it is tracked separately (stellata-lo5.10).

## Geometric binary inference

`inferBinaries` in `binary-flags-pure.ts` takes `Sorted` records, so it
runs after the record sort and its indices are final
([Record phases](../record/README.md#record-phases)). Spatial grid keyed at `BINARY_MAX_SEP_PC = 0.005 pc`
(≈1030 AU) using a three-axis hash; for each star, check own cell + 26
neighbours and record the nearest neighbour within the threshold.

Why this threshold: at the current `minDistance = 0.005 pc` orbit,
anything farther than that subtends >45° from the camera — it wouldn't
fit the viewport as a visual "system", which is what the render layer
wants. Wider bound pairs exist in the catalog but won't render usefully.

`binaryPairs` and `binaryMutualPairs` in build-counts pin what the pass
finds. The separation threshold, not catalogue membership, is what bounds
it — every wider bound pair reaches chart mode through the CCDM pass or
through companion promotion instead.

Each star's **directed** nearest, `inferBinaries`' `nearest`, is attached as `companionIdx` ([Field groups](../record/README.md#field-groups)): A's
nearest may be B while B's nearest is some third star C. The
relation is one-way. The renderer reads this as "the partner to keep
in frame" (zoom-fit, disc-mask), which is well-defined even when
asymmetric.

The geometric claim on flag bit 4 (`0x10`, `groupPrimaryClaims` over the mutual pairs) is
stricter: only the **brighter member of a mutual pair** — A↔B where each
is the other's directed nearest ([Binary-primary claims](#binary-primary-claims)).
Mutual-only avoids over-flagging in dense clusters where a star's
directed nearest happens to be a third star already paired with
someone else, and ensures the chart-mode wings glyph appears once
per system on the canonical anchor.

## CCDM double-star cross-match

Visual binaries get the same `flags` bit 4 the geometric pass uses, so
chart mode renders wings on either source with no renderer-side
changes. The geometric pass reaches only what fits its `0.005 pc` cell;
the CCDM pass pulls in the wider systems where the primary has a HIP —
Sirius, Mizar, Castor, α Cen, Polaris, Albireo, γ And, ε Lyr, etc.

`parseHipCcdm` in `visual-doubles.ts` reads `data/hipparcos/hip_ccdm.tsv`, a
three-column slice of the **Hipparcos main catalogue** (VizieR
`I/239/hip_main`). The `CCDM` column on each Hipparcos row carries
the cross-reference into the Catalog of the Components of Double
and Multiple stars
([Dommanget 1994](/data/papers/index.md#dommanget1994)), the curated
pre-WDS register of visual doubles. CCDM alone is too permissive — it
lumps physical pairs together with wide line-of-sight optical
pairs that happen to land near each other on the sky, so flagging
on `CCDM != ""` alone tags Vega, Pollux, and ~19k other stars
including a substantial optical-pair tail.

To gate optical pairs out, we additionally filter on Hipparcos's
own `MultFlag` (H59) column:

| `MultFlag` | Meaning                                | Action |
|------------|----------------------------------------|--------|
| `C`        | Component star in a Hipparcos system   | keep   |
| `G`        | Double resolved within Hipparcos field | keep   |
| `O`        | Orbit known (spectroscopic / astrom.)  | keep   |
| blank      | CCDM listed but Hipparcos didn't model | drop   |
| `V`        | Variability-induced double             | drop   |
| `X`        | Stochastic, low confidence             | drop   |

This drops the bulk of optical pairs while preserving every
binary Hipparcos itself confirmed.

A handful of canonical visual doubles fall through the gate
because Hipparcos modelled them as single stars (`Ncomp=1`,
blank `MultFlag`) — typically wide pairs where the secondary is
faint or angularly outside what Hipparcos resolved.
**`KNOWN_VISUAL_DOUBLES`** in `visual-doubles.ts` recovers them
unconditionally. The structure is a list of `{components, reason}`
systems — each entry is one physical system whose `components`
array is the HIPs known to belong to it (one or more) plus a
human-readable justification. The same primary-only flagging that
applies to real CCDM groups applies here, so 61 Cyg A and B share
one entry rather than two and only the brighter (A) gets the
wings glyph. Current list: Polaris (sep 18″ Polaris B), ε¹ Lyr
(inner pair 2.4″), 61 Cyg A+B (the famous nearby K-dwarf pair).
Visual review of new chart-mode renders may surface more — extend
conservatively.

Why this and not TDSC or WDS directly:

- <a id="tdsc"></a>**TDSC**
  ([Fabricius 2002b](/data/papers/index.md#fabricius2002b)) is built
  from Tycho-2, which misses some very bright doubles outright
  (Sect. 3.2); bright components Tycho-2 did not detect reach TDSC only
  through its Supplement's Hipparcos / Tycho-1 data (Sect. 3.4). CCDM
  has no such gap.
- **WDS** itself doesn't carry HIP. Doing positional matching
  ourselves would invite false positives in dense fields. CCDM
  side-steps that by giving us the HIP↔system mapping pre-built.

The file is a VizieR TSV fetched once from
`vizier.cds.unistra.fr/viz-bin/asu-tsv?-source=I/239/hip_main&-out=HIP,CCDM,MultFlag&-out.max=unlimited`
and committed via Git LFS. The parser tolerates VizieR's preamble
(`#` comment lines, header row, dash-separator row). Required
columns are the literal labels `HIP`, `CCDM`, and `MultFlag`; if a
future fetch renames them the build fails with a clear message
naming the actual header that was read.

No separation gate at the per-row level (CCDM and Hipparcos's
`rho` column are both inconsistently populated). The chart-mode
wings glyph is iconic rather than a depiction of resolved pair
geometry, so even Sirius B at ΔV ≈ 10 earns wings on Sirius A.

### Optical-double suppression

CCDM+MultFlag=C/G/O still keeps a tail of wide line-of-sight
optical pairs Gaia can now split in 3D — HIP pairs sharing one
CCDM identifier that sit hundreds of pc apart along the sightline.
Flagging their brightest member paints wings on a star with no
bound companion. `isOpticalDoubleMember` (`binary-flags-pure.ts`)
vetoes that flag, but only on **positive** evidence the asserted
pair is optical, never on mere absence of physical evidence — so a
noisy parallax can never strip real wings. System membership applies the
same predicate to every member of a group
(`../system-membership/README.md#evidence-sources`):

- **Physical-evidence keep.** The picked primary keeps its wings
  when it is a component of a kept physical pair in
  `data/binaries/multiples.tsv` (the binaries pipeline's Stage-5
  optical filter already vetted it as bound — the `physicalHips` /
  `physicalGaia` sets), when it is eclipsing (extrinsic wings
  earned), or when the geometric claim already took a member of its group
  (honoured upstream: `groupPrimaryClaims` skips the group before the gate
  runs). The curated `KNOWN_VISUAL_DOUBLES` HIPs are folded
  into `physicalHips` so they are never suppressed. This is the gate
  that keeps η Cas (Achird A, its real A/B pair) and β¹ Cyg
  (Albireo, its resolved Aa/Ac inner pair) winged even though each
  CCDM group also holds a wide optical sibling.
- **Optical suppress.** Otherwise the nearest same-group catalog
  sibling with a Gaia-quality distance is measured in 3D; a
  separation beyond `OPTICAL_DOUBLE_MIN_SEP_PC = 1.0` pc (the
  Galactic tidal-disruption limit, mirroring the binaries
  pipeline's Stage-5 `SEPARATION_LIMIT_PC`) marks it optical and
  drops the wings. Both the primary and the sibling must carry a
  Gaia-quality distance (`hasGaiaQualityDistance` on the record's own
  `distVia` — the `gaia_dr3_inversion` and `bailer_jones` tiers) for the
  separation to be trusted; absent that, the wings stand. Nearest-sibling means
  a physically-close catalog member keeps the wings regardless of a
  wide background star that merely shares the CCDM string — the
  failure mode that made a naive "3D-separation over full CCDM
  membership" test regress η Cas. Counted `ccdmSuppressedOptical`
  against `ccdmFlagged`; median suppressed separation ~54 pc.

`parseHipCcdm` returns systems grouped by `CCDM_ID`, **real CCDM strings
only** — it skips any HIP the curated list already claims, and mints no
key of its own for one. `doublesEvidence` unions the two as bare component
lists rather than keyed groups, so a curated system never needs a CCDM
identifier it does not have, and resolves each to its catalogue records
once (`resolveGroups`: deduplicated, ascending, empty groups dropped) for
both the wings claim and system membership.
`ccdmClaims` (`visual-doubles.ts`, over `groupPrimaryClaims`) then walks
each group, skips it when any member is already claimed, picks the
**brightest** catalog member (lowest `absmag`, among
[lit](/src/catalog-format/record/README.md#no-light-records) records only:
`pickBrightest`), and — unless the
optical-double gate above vetoes it — claims only that one, so each
Hipparcos-resolved system contributes exactly one chart-mode wings
glyph, matching the geometric claim's mutual-primary semantics. CCDM
secondaries are never claimed. No `companionIdx` write —
the secondary often isn't a catalog record at all, and
the renderer's zoom-fit code at `stellata.ts` already guards on
`companion ≥ 0`, so a flagged-but-unpaired primary is fine.

`HIP_CCDM` is a declared source, so a missing CCDM file fails the build
with its re-fetch hint.

## Binary-primary claims

Four passes decide which records carry `FLAG_BINARY_PRIMARY`, the
chart-mode wings bit, and none of them writes it. Each is a claimant
(`PrimaryClaimant`): handed the set of records every earlier claimant
took, it returns the records it claims and its counts. `binaryPrimaries`
(`binary-flags-pure.ts`) runs them in its argument order and unions the
claims; `sortedPasses` (`../stages/sorted-stage.ts`) is its one caller,
and the precedence is that call's argument order:

1. **Geometric** — `groupPrimaryClaims` over the mutual pairs, the brighter of each
   ([Geometric binary inference](#geometric-binary-inference)).
2. **CCDM** — `ccdmClaims` ([CCDM double-star cross-match](#ccdm-double-star-cross-match)).
3. **Eclipsing** — `eclipsingClaims`, every lit `VAR_TYPE_ECLIPSING` record
   not yet claimed (`../parse/gcvs/README.md`).
4. **Renderable companions** — `renderableCompanionClaims`
   ([Renderable-companion wings](../companions/record-index/README.md#renderable-companion-wings)).

A claimant that skips a group with a claimed member also skips one with a
member it claimed itself earlier in the same pass, so its order among its
own groups is part of its answer. `encodeCatalog` sets the bit from the
union (`../record/README.md`); a record's own `flags` never carries it.
Each claimant's count is the claims it made, so a claim one claimant
gains is a skip for every later one.

## System distance coherence

`system-coherence.ts` runs **before companion promotion**, over the
kept-physical pair rows of `multiples.tsv`. `systemCoherenceVerdicts`
decides and moves nothing: one `SystemVerdict` per system, naming its anchor
and each member's verdict. `applySystemCoherence` then moves the snapped
members. The verdicts' count is their lineage folded per code
([Coherence lineage](#coherence-lineage)). A later system
anchored on a record an earlier system snapped is decided on that record's
snapped distance, computed exactly as the applied record will read it, so
the split leaves catalog.bin unchanged. The verdicts are also the pass's
lineage, a row per record ([Coherence lineage](#coherence-lineage)), so
`pnpm run trace` shows which anchor a snapped record moved onto and the
distance it replaced. Two members of a bound WDS
system carry independently-measured catalog distances whose noise
scatter (a fraction of a parsec at ~50 pc) dwarfs the pair's true
physical size (hundreds of AU), so without this pass the pair renders
visibly split along the sightline from any nearby vantage — the
camera-anywhere failure the single-star distance stack can't see.

Per WDS root with ≥2 resolved own-record members:

- **Anchor pick — purpose-aware, not recency-aware.** Best tier wins:
  clean unsaturated Gaia 5p (`isCoherenceAnchorGrade`, in
  `anchor-grade-pure.ts` — calibrated parallax > 0,
  RUWE ≤ 1.4 and ipd_frac_multi_peak ≤ 2 **percent** — the fit
  `gaia5pUnreliable` (`../distance/gaia-distrust.ts`) passes, the same
  predicate the direction cascade routes on — and G ≥ 3.0), then a HIP2
  parallax [above the S/N floor](../distance/parallax/README.md#two-precision-lines-and-why-only-one-is-a-gate), then
  [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) membership, then
  inherited. That predicate is exported: the parallax cascade's
  `pair_member_parallax` tier lends the same grade of fit to a member
  Gaia fitted no parallax for at all, one pass earlier
  (`../distance/parallax/README.md`). Two mechanisms doing their own
  job — the tier decides where a member ships, this pass then snaps it
  onto the anchor RECORD's distance for intra-system consistency.
  HIP2's long baseline beats Gaia exactly where Gaia is
  saturated or binarity-corrupted (Acrux). A member hosting its own
  sub-pair (Acrux C = Ca,Cb) never takes the clean-Gaia tier —
  photocentre wobble on periods beyond Gaia's baseline corrupts the 5p
  parallax without tripping RUWE. Ties break pair-primary first, then —
  in the clean-Gaia tier only — the smaller fractional parallax error, then
  the WDS-canonical letter.
- **Why precision sits between side and letter.** γ Vel is the case it was
  added for: B (γ¹, 2.6052 ± 0.1235 mas) and C (2.9193 ± 0.0348) are both
  clean-Gaia pair primaries, and the letter handed the system B's 392.3 pc
  where C, D, E and the interferometric orbit (336 +8/−7 pc) agree near
  340; ranked on precision it ships at 340.8. It stays **below pair-primary
  side**: GJ 4's wide F is the most precise member (0.020%), and anchoring
  on it leaves A and B each 3–4σ from F, so both keep their own depths and
  the tight AB orbit splits ~2,000 AU along the sightline. It stays **out of
  the HIP2 tier**: those records are routinely placed by
  [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) on a
  non-anchor-grade Gaia fit, so their HIP2 error ranks a fit they do not
  ship — HIP 185 / 190 would move from 87.5 to 99.4 pc against HIP2's 77–87.
- **Precision veto on a member anchor.** Tier ranks PROVENANCE, and it is
  the pair primary's placement every member is about to be moved onto, so
  a member displacing the primary must also be the better MEASUREMENT: the
  fractional parallax error `anchorEvidence` returns beside each member's tier
  is compared, and the primary keeps the anchor when it wins. Only a fit clearing the
  anchor-grade bar counts — a fit that bar rejects publishes a formal
  sigma understating its own error — and `hostsSubsystem` bars the Gaia
  branch here exactly as it does in the tier pick, so a sub-pair's
  photocentre wobble cannot be read as precision. Coded
  `coherence.anchor.precision-vetoed`. Polaris is the case the
  veto stands aside for: A is Gaia-saturated at HIP2's 1.46% while B, which
  a V ≤ 11 floor admits, measures 0.24% clean — the member is six times
  better and takes the anchor, moving the system to 136.965 pc. A member
  that outranks a MEASURED primary is always measured itself (nothing below
  the HIP2 tier carries a trusted fit), so the veto turns on the comparison
  alone.
- **Anchor placement-consistency gate.** A picked anchor whose rendered
  catalog distance contradicts its own best parallax — by >3σ AND >20%
  of the anchor distance — poisons the whole system, so the system is
  skipped and members keep their own distances. μ¹ Sco is the case: its
  RUWE-corrupted Gaia parallax (1.87 ± 0.74 mas) gets a
  [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021)
  placement at 1685.7 pc while HIP2 measures ~154 pc; without this gate
  the corrupted parallax's huge σ made μ² Sco's honest 176.6 pc read as
  a <3σ gap and dragged it out to 1.7 kpc. Coded
  `coherence.anchor.inconsistent.*`. (The μ¹ Sco record's own B-J
  placement is a separate open defect.)
- **Radial snap with a significance gate.** Every other member moves
  radially to the anchor's distance (direction preserved — it is
  mas-accurate regardless of parallax quality) UNLESS its own parallax, the
  [smaller-error](../distance/parallax/README.md#the-smallest-error-wins) of its Gaia, HIP2 and V/70A ones (`resolveOwnParallax`),
  gap from the anchor is significant at ≥3σ of the combined parallax
  error (`COHERENCE_RADIAL_SIGMA`, mirroring Stage 5's
  `RADIAL_SEPARATION_SIGMA`), two Gaia parallaxes on their common
  calibration footing ([Comparing two rows](../distance/gaia-calibration/README.md#comparing-two-rows)) — genuinely measured depth
  (α Cen–Proxima, 61 Cyg A/B) survives. Members with no error model
  snap only across gaps within 20% of the anchor distance (1 pc floor
  for nearby systems); a wider gap is a genuine catalog disagreement
  and the member keeps its own distance.
- **Brightness invariance.** A repositioned member's absmag shifts by
  `5·log₁₀(d_old/d_new)` and its Stefan-Boltzmann radius follows
  (R ∝ √L at fixed Teff), so its de-extincted apparent magnitude doesn't
  change (`snapPhotometry`, called with no A_V at either end). Its observed
  magnitude moves by the A_V difference between the two positions
  (`stellata-hooj.47.1`); re-curation's held move calls the same function
  with both A_V values
  ([Re-curation](../companions/README.md#re-curation-of-an-already-in-catalog-member)).

Running before promotion means minted companions tangent-project off
already-coherent anchors, and the baked pair geometry in catalog.bin
matches what `binaries.bin` renders. Pinned in build-counts as the
`coherence` stage's block: one key per live code
([Coherence lineage](#coherence-lineage)).
[Multiple-star pipeline](/docs/science-multiple-star-pipeline.md#multiple-star-pipeline)
carries the science framing.

### Coherence lineage

The pass is a stage of the [lineage](../lineage/README.md) contract
(`coherence-lineage-pure.ts`), between size and promotion.
`coherenceLineageRows` serialises each `SystemVerdict` through an exhaustive
`switch`. A system's anchor gets `coherence.anchor.*`, or `anchor.inconsistent.*` /
`anchor.unplaced.*` when the pass skips the system; each ends in how the
anchor was picked — `member-won` (a non-primary member outranked the pair
primary), `precision-vetoed` (the primary kept it on a more precise
parallax) or `anchor-won` (no member outranked the primary) — exclusive,
since a veto leaves the member unwon. Each member the system decides
gets a `snapped`, `unmoved.*` or `kept.*` row, and every other record gets
`coherence.not-applicable`. A record two systems decide (an earlier system's
snapped member that anchors a later one) carries a row from each, and
`params.root` tells them apart. Every row names its WDS root and the anchor's tier.
A member row names its anchor by origin key in `params.anchor`, which is how
`trace` gets from a snapped record to the record it moved onto, and a snapped
row carries the distance it replaced and the one it ships (`from_pc`, `to_pc`).
Beside it, two uncited rows name what the move did to the record's walked
brightness and size: `coherence.brightness.held` with the absmag it now carries
(`params.absmag`, to the size stage's `ABSMAG_PARAM_DECIMALS`) and
`coherence.size.rescaled` with the factor its radius scaled by
(`params.factor`, to `RADIUS_FACTOR_PARAM_DECIMALS`) — the `toAbsmag` and `radiusFactor` the snapped verdict
carries, which `snapPhotometry` computed and the move applies. A record promotion re-curates or dims afterwards carries
promotion's rows for those values too
([Promotion lineage](../companions/promotion-lineage/README.md#promotion-lineage)). The evidence is the row the anchor's tier rests on: its Gaia DR3 or Hipparcos-2
astrometry row, or its Bailer-Jones posterior. The inherited tier cites none.
Coherence founds no record, so it writes no identity rows, and every code's
effect is `none`.

The stage's count block is its lines folded per live code
(`countedStageLineage`, [Counts fold from lineage](../lineage/README.md#counts-fold-from-lineage)),
filed in the count snapshot as stage `coherence`. `coherenceFigures` sums
the codes into the pass's headline figures — systems, members repositioned,
member-anchor wins, precision vetoes, depths kept — and `coherenceSummary`
is the build log's line over them.

Measured 2026-11-05: one row per record that exists before promotion mints
companions, all but about 4,600 of them `not-applicable` (66 MB plain),
7.5 MB gzipped in 0.7 s without a diff; `COHERENCE_LINEAGE_BUDGET` pins
8.2 MB and 18 s: a CI run with a diff, building the lines inside the window,
took 11.8 s (2026-11-08).
