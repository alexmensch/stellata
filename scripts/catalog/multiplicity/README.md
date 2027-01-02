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
  hip-ccdm-row-key-pure.ts        HIP_CCDM_ROW_KEY, its row key, for
                                  lineage that cites a row unopened.
  vizier-rule-pure.ts (+ test)    skipVizierRule: that table past the rule.
                                  A reformatted rule (`=====`) reaches the
                                  readers, whose HIP cell then throws.
  binary-flags-pure.ts (+ test)   Geometric binary inference
                                  (inferBinaries, over mutualPairs), the
                                  FLAG_BINARY_PRIMARY claimants' one
                                  per-group rule (groupPrimaryClaims, which
                                  all four run, one verdict per
                                  RecordGroup), the optical-double gate
                                  CCDM's consults
                                  (isOpticalDoubleMember, per member),
                                  the geometric and pair-variable claimants
                                  — and binaryPrimaries, the one combine, in
                                  PRIMARY_CLAIMANTS order
                                  (#binary-primary-claims). Pure.
  multiplicity-lineage-pure.ts    The claims and system membership as a
    (+ test)                      lineage stage: its reason codes, its count
                                  block and the serialiser over both
                                  (#multiplicity-lineage).
  multiplicity-stage-pure.ts      MultiplicityDerivedCounts, the counts no
    (+ test)                      lineage row states, which each pass
                                  returns its share of under its snapshot
                                  key (system membership's included,
                                  ../system-membership/README.md#counts,
                                  and ../companions/eclipsing-pair/'s);
                                  the stage's log lines; and
                                  multiplicityStatuses (#multiplicity-status).
  visual-doubles.ts (+ test)      The CCDM cross-match: parseHipCcdm,
                                  KNOWN_VISUAL_DOUBLES, doublesEvidence (the
                                  two unioned with the gate's context, read
                                  by the wings pass and system membership)
                                  and the tiered optical-double suppression
                                  cascade.
  system-coherence.ts (+ test)    Draws each record a pair row names at the
                                  distance the row states: the verdicts,
                                  then the move
                                  (#system-distance-coherence).
  held-photometry-pure.ts         heldPhotometry: the absmag, B−V and radius
    (+ test)                      a record ships after a move
                                  (#brightness-invariance).
  drawn-depth-gate.test.ts        Every kept pair of the built catalogue
                                  drawn over 1 pc apart, counted under why
                                  (#what-stays-apart); self-skips without a
                                  built catalogue.
  coherence-lineage-pure.ts       The pass as a lineage stage: its reason
    (+ test)                      codes and the serialiser over its
                                  verdicts
                                  (#coherence-lineage).
  anchor-grade-pure.ts            isAnchorGrade and its two
                                  thresholds: a calibrated parallax > 0,
                                  RUWE ≤ 1.4, ipd_frac_multi_peak ≤ 2
                                  percent and G ≥ 3.0. Pure, and imported by
                                  the parallax cascade's pair_member tier
                                  and companion promotion.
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
`multiplicityResolved` / `multiplicityUnresolved` in the multiplicity-derived
count block; pinned per-star in `known-stars.test.ts`. The runtime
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

The geometric claim on flag bit 4 (`0x10`, `geometricClaims`) is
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
  `physicalGaia` sets), when GCVS or Gaia names it a close pair (extrinsic wings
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
  membership" test regress η Cas. Counted `multiplicity.primary.optical`
  against `multiplicity.primary.ccdm`; median suppressed separation ~54 pc.

`parseHipCcdm` returns systems grouped by `CCDM_ID`, **real CCDM strings
only** — it skips any HIP the curated list already claims, and mints no
key of its own for one. `doublesEvidence` unions the two as `RecordGroup`s,
a CCDM group under its CCDM id and a curated system under none, and resolves
each to its catalogue records once (`resolveGroups`: deduplicated, ascending, empty groups dropped) for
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
took, it returns one verdict per group of records it weighs — the group's
brightest lit member `claimed`, or passed over because the group already
holds a primary (`group-claimed`, naming it) or is an `optical` double.
`binaryPrimaries` (`binary-flags-pure.ts`) runs them in `PRIMARY_CLAIMANTS`
order, which is the precedence, and unions the claims; `sortedPasses`
(`../stages/sorted-stage.ts`) is its one caller:

1. **Geometric** — `geometricClaims`, the brighter of each mutual pair
   ([Geometric binary inference](#geometric-binary-inference)).
2. **CCDM** — `ccdmClaims` ([CCDM double-star cross-match](#ccdm-double-star-cross-match)).
3. **Pair variables** — `pairVariableClaims`, every lit record
   whose GCVS type names a close pair, or that Gaia DR3 lists as an eclipsing
   binary (`pairComponent`), not yet claimed (`../parse/gcvs/README.md`,
   `../parse/gaia-variability/README.md`).
4. **Renderable companions** — `renderableCompanionClaims`
   ([Renderable-companion wings](../companions/record-index/README.md#renderable-companion-wings)).

A claimant that skips a group with a claimed member also skips one with a
member it claimed itself earlier in the same pass, so its order among its
own groups is part of its answer. `encodeCatalog` sets the bit from the
union (`../record/README.md`); a record's own `flags` never carries it.
Each claimant's count is its `multiplicity.primary.<claimant>` rows
([Multiplicity lineage](#multiplicity-lineage)), so a claim one claimant
gains is a skip for every later one.

### Multiplicity lineage

The claims and [system membership](../system-membership/README.md) are one
stage of the [lineage](../lineage/README.md) contract
(`multiplicity-lineage-pure.ts`), after overlap. Every record has one
`primary` and one `system` outcome, or `multiplicity.not-applicable` alone
where no claimant weighs it and no double-star evidence names it:

| Code | Written for |
| --- | --- |
| `primary.<claimant>` | the record that carries the wings bit, under the claimant that won it: the rest of its group cited, with the `i239-ccdm` rows of a CCDM group; `ccdm_id` / `wds_id` name the group, `gcvs` the variable |
| `primary.group-claimed` | a claimant's pick passed over: the `claimant`, the `holder` its group already had — the pick itself where an earlier claimant took it — with the group named and cited as the claimant's own row would |
| `primary.optical` | the CCDM pick the optical-double gate refused |
| `system.wds` / `.geometric` / `.ccdm` | a system member, under the route that placed it ([The union](../system-membership/README.md#the-union)), with its `system` and `position` |
| `system.wds-identity` / `.wds-ambiguous` / `.wds-token-conflict` / `.ccdm-optical` / `.geometric-lent` | evidence naming the record that a gate set aside |
| `system.wds-alone` / `.ccdm-alone` | evidence that names the record and leaves it no other record to join |
| `primary.none` / `system.none` | the half that does not hold, for a record the other half names |

`system` is the origin key of the system's first record in catalogue order.
`position` is the path of groups from `root` to the record: a group by its WDS
component token, or by its first record's key in brackets where it has none.
`component` on a `system.wds` row is the token the record itself sits at, which
the tree drops when a token holds one record. A curated
`KNOWN_VISUAL_DOUBLES` system has no CCDM id, so its rows carry no `ccdm_id`
and cite no CCDM row.

The stage's count block is its lines folded per code; the counts no row
states (pairs, groups, systems, the status byte's tallies, the no-record
companions' and the eclipsing companions') are `multiplicity-derived`. It founds
no record, so it writes no identity rows, and every code's effect is `none`.
`MULTIPLICITY_LINEAGE_BUDGET` pins 10.2 MB and 18 s: 1,065,763 rows came to
9,967,596 bytes gzipped, written in 3.1 s with no diff on the M6 (2027-01-02).

## System distance coherence

`system-coherence.ts` runs **before companion promotion** and draws every
record a kept pair row of `multiples.tsv` names at the distance that row
states (`dist_pc`). The build that writes the table decides the distance
([System placement](../../binaries/placement/README.md#one-distance)): which
stars belong together, what they average to, and which are measurably nearer or
farther than their system. Nothing is weighed again here, so a pair's records,
the companions minted off them and the light the table gives each are all at one
distance. A row whose star was set apart by real depth (Proxima) states its own.

`systemCoherenceVerdicts` decides and moves nothing: one `CoherenceVerdict` per
record a pair row names, naming the row. `applySystemCoherence` moves them.

- **Which row.** A record is a row's by the row's Gaia source, else its HIP. A
  star in two WDS systems reads the row of its **closest pair on the sky**, as the
  placement gives a star two others claim to the nearer
  ([A star two others claim](../../binaries/placement/README.md#a-star-two-others-claim));
  a row with no separation ranks last, and equals take the first. The distances set aside are
  each a lineage row.
- **No distance.** Where no row of the record states one, its system's primary
  measures nothing, and the record keeps its catalogue distance.
- **A record alone is moved too**: its companions are minted off it.
- **What a move holds.** The direction, the radial velocity and the proper
  motion: the velocity across the line of sight scales with the distance, or the
  star would drift across the sky at the wrong rate as the clock runs.
- <a id="brightness-invariance"></a>**Brightness invariance.** The catalogue measured one V and one B−V, whatever
  the distance, so a move holds both (`heldPhotometry`, in
  `held-photometry-pure.ts`): absmag is that V at the new distance less the
  Sol-to-star A_V there, and a measured `ci` (`ciObserved`) that B−V less the
  reddening there. A colour read off the spectral class is intrinsic and stays.
  The Stefan-Boltzmann radius follows the absmag (R ∝ √L at fixed Teff).
  Re-curation's held move calls the same function
  ([Re-curation](../companions/README.md#re-curation-of-an-already-in-catalog-member)).
- **What stops a move.** A distance past `MAX_DIST_PC`, or a speed past the
  walk's sanity ceiling, fails the build naming the record and its row.

### What stays apart

`drawn-depth-gate.test.ts` pins the kept pairs still drawn over 1 pc apart, 63
of 18,011 (2026-12-28), each under one reason:

- **Own distances** (26): the table gives the two ends different ones, by real
  depth or because their system's primary measures nothing.
- **One end unplaced** (14): that end keeps its catalogue distance.
- **Claimed by another system** (22): an end, or the star it was minted off, is
  drawn at its closer pair's distance in another WDS system; most are in M67.
- **Named** (1): a defect of the pair's own, with its reason in the test.

`distVia` keeps naming the tier the record's own distance came from.
[Multiple-star pipeline](/docs/science-multiple-star-pipeline.md#intra-system-distance-coherence)
carries the science framing.

### Coherence lineage

The pass is a stage of the [lineage](../lineage/README.md) contract
(`coherence-lineage-pure.ts`), between size and promotion, with a row per record:

| Code | Written for |
| --- | --- |
| `coherence.moved` | a record moved to its row's distance: `from_pc`, `to_pc`, citing the row |
| `coherence.moved.brightness` / `.size` | beside it, the `absmag` the record now carries (to the size stage's `ABSMAG_PARAM_DECIMALS`) with the A_V at each end, and the `factor` its radius scaled by (`RADIUS_FACTOR_PARAM_DECIMALS`) |
| `coherence.moved.colour` | beside it, the `ci` of a record whose measured B−V the new A_V changed |
| `coherence.unmoved.at-system-distance` | a record already there |
| `coherence.unmoved.unplaced` | a record none of whose rows states a distance |
| `coherence.closer-pair` | each different distance a wider pair's row states, set aside |
| `coherence.no-pair` | every other record |

The row cited (`multiples:<system_id>/<comp>`) is how `trace` gets from a record
to its component's own rows. A record promotion re-curates or dims afterwards
carries promotion's rows for its brightness and size too
([Promotion lineage](../companions/promotion-lineage/README.md#promotion-lineage)).
Coherence founds no record, so it writes no identity rows, and every code's
effect is `none`.

The stage's count block is its lines folded per live code
(`countedStageLineage`, [Counts fold from lineage](../lineage/README.md#counts-fold-from-lineage)),
filed in the count snapshot as stage `coherence`; `coherenceSummary` is the build
log's line over it.

`COHERENCE_LINEAGE_BUDGET` pins 8.7 MB and 18 s: 999,884 rows came to 8,217,757
bytes gzipped, written in 1.2 s on the M6 (2026-12-28); a CI run with a diff
took 11.8 s (2026-11-08).
