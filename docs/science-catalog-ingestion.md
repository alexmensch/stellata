# Stellar catalog ingestion

Covers the AT-HYG/Gaia/Hipparcos merge, the [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) and
LMC-kinematic distance overrides, driver-astrometry precision, and
current-epoch space-motion propagation. Spans `scripts/catalog/`, `data/athyg/`,
`data/gaia/`, `data/bailer-jones/`. See `SCIENCE.md` for scope
principles and data-source policy that apply across the whole catalog,
and `docs/catalog-driver.md` for where the row set itself is going.

## AT-HYG is being retired as the driver — read this first

**A decision taken 2026-07-27 supersedes the "keep AT-HYG as the driver"
call this document records below.** Catalogue accuracy settled it: Gaia
DR3 becomes the membership driver, the classic identifiers (HD / HR /
Bayer / Flamsteed / HIP / Gl) become a label overlay joined onto it
rather than a membership source, and each remaining field moves to its
own source cascade. The durable contract — driver model, identifier
sources, rescue tiers, per-field cascades, and the parity gate any
membership change must pass — is **`docs/catalog-driver.md`**. Phase
sequencing, per-child scope, and the audit empirics live in bd (epic
`stellata-3bsf`, then magnitude completeness, then Gaia DR4); this
document deliberately carries none of that.

What that means for reading the rest of this file:

- **Still current.** The distance stack ([Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) → LMC kinematic →
  bounded-scope cutoff), the direction cascade, Apsis parameters, and
  space-motion propagation are all driver-independent — they key on
  `gaia_source_id`, and the swap does not touch them. That is why the
  astrometry decision below is a *scoped* decision that survives.
- **Historical.** Everything framed on AT-HYG's own columns — the `*_src`
  provenance survey, the Tycho/HIP magnitude-family split, the cross-match
  completeness artefact — describes the input set a build that no longer
  exists read. AT-HYG has left the input set entirely: membership is the
  primaries-derived manifest (`data/membership/membership-manifest.tsv`,
  [§ 3.1](/docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)), which `readStars` walks, and the frozen
  inherited spine survives only as that manifest's baseline and its record of
  AT-HYG's merge decisions.
- **Already moved.** Johnson V and absolute magnitude no longer come
  from AT-HYG at all: V is transformed from Gaia photometry with a
  printed-Hipparcos rescue tier, and absmag is always derived from
  (V, distance) — `scripts/catalog/photometry/README.md`.

AT-HYG is not a single survey — it's a heterogeneous merge that David
Nash maintains across Tycho-2 (bulk positions and photometry, ~2.5M
stars complete to V≈11), Hipparcos (the bright end), Gaia DR3 (most
distances and a small fraction of positions), and Gliese (nearby stars).
The classic-IDs subset we consume isn't a population from any one of
those — it's whichever rows from the merge carry at least one classical
designation (proper name, Bayer, Flamsteed, HIP, HD, HR, or Gliese).

**Per-row provenance.** Every row carries four `*_src` columns naming
which underlying catalog supplied each piece of data:

- `pos_src` — origin of `ra`/`dec`. ~99.4% Tycho-2 (`T`), <1% HIP / GJ.
- `dist_src` — origin of `dist` and the derived `x0`/`y0`/`z0`. ~97.9%
  Gaia DR3 (`G_R3`), ~1.2% no distance available (`N`), small remainders
  from HIP / Gaia DR2 / Gliese.
- `mag_src` — origin of apparent `mag`. ~62.5% Tycho-2 V_T (`T`),
  ~37.2% Hipparcos (`HIP`), <1% Gliese.
- `pm_src` — origin of proper motion. Nothing reads it: the space-motion
  cascade takes its PM from whichever tier the direction cascade selected,
  and re-keys through the rescue cascade where that tier states none
  ([Current-epoch star positions](#current-epoch-star-positions--space-motion-propagation-to-t)).

The two source families have meaningfully different magnitude
distributions: HIP-sourced rows average `mag ≈ 8.4`, while Tycho-sourced
rows average `mag ≈ 10.2` and reach the Tycho-2 completeness limit at
V_T ≈ 11.5. This is a statement about **which rows exist**, and it
outlives the driver swap — the manifest's spine-origin rows are exactly this
population, so the `naked-eye` (m_lim = 6.5) preset still draws essentially
only from
the HIP family while `binoculars` (10.5) and `all` (15) progressively
expose the Tycho-dominated one. What each of those rows is *rendered* at
is no longer AT-HYG's `mag`: the V cascade resolves it per record
(`scripts/catalog/photometry/README.md`). Pushing the population itself
deeper — a Gaia-native V ≤ 11 floor — is the completeness phase, not this
document.

**What we keep at build time.** No AT-HYG cell gates membership any more. A
manifest row leaves without a record in one of two ways
([Per-row pipeline](/scripts/catalog/parse/README.md#per-row-pipeline)):

1. **A park**, ledgered in `data/membership/parked-ledger.tsv` — the parallax
   cascade reaches no owned measurement, the V cascade reaches no magnitude,
   or no direction tier states a position. A record needs a place and a
   brightness, and [§ 6.1](catalog-driver.md#61-record-parity) requires
   every such row be named rather than counted.
2. **A failed build** — the row is past `dist > 50,000 pc` after every
   override. That means a reference table disagreeing with the tiers above
   it, never a membership decision, so the walk throws naming the row.

That distance cutoff is a **bounded-scope statement about which populations
the model represents**, not a primary include/exclude filter. It is positioned
just past the LMC distance (49.59 kpc, [Pietrzyński 2019](/data/papers/index.md#pietrzynski2019)) because the
stellar populations currently modelled reach from Sol out to and including the
LMC. Stars beyond LMC depth are unmodelled extragalactic by construction; SMC,
Sgr dSph, and M31 supergiants would be candidates for future modelled
populations, and the cutoff bumps in sync with each new population the renderer
takes responsibility for. The cutoff runs **after** the multi-layer
distance-refinement stack below, so a star that B-J or the LMC kinematic
override rescued from a catastrophic 1/π estimate keeps its corrected distance
whenever that distance falls inside scope.

There is no source-aware filtering. The 100-byte v9 binary record
preserves none of the `*_src` columns either, so the renderer can't
distinguish a Tycho-positioned, Gaia-distanced row from a "pure"
Hipparcos one — every star is shaded by the same physical model
([Stellar physics](/docs/science-stellar-modelling.md#stellar-physics),
[Stellar perception model](/docs/science-stellar-modelling.md#stellar-perception-model)). The record does carry each
star's Gaia DR3 `source_id` (when AT-HYG has it) plus Apsis
astrophysical parameters (Teff/logg/[M/H]/A0 from gspphot ∪ gspspec)
keyed by it — the source-ID anchor downstream consumers (cross-match
and Apsis-direct stellar parameters) key off.

<a id="multi-layer-distance-refinement"></a>**Multi-layer distance refinement.** Three overrides run in fixed order
on every AT-HYG row before the bounded-scope cutoff above fires:

1. **[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) Bayesian posterior** — replaces the catastrophic
   1/π Gaia inverse-parallax estimator for AT-HYG rows whose distance
   was sourced from Gaia DR3 (or DR2) parallax. Targets the noisy
   regime that hosts the brightest, most luminous, longest-baseline
   stars (B/A supergiants, AGB stars), where Lutz-Kelker bias plus the
   sampling distribution's heavy tail push individual estimators by an
   order of magnitude.
2. **LMC kinematic override** — replaces B-J's mis-anchored posterior
   for stars in the LMC field, using a sky-cone + bulk-PM
   identification pinned to [Pietrzyński 2019](/data/papers/index.md#pietrzynski2019)'s eclipsing-
   binary distance to the LMC's centre. Motion alone is not
   membership: a star whose own parallax sits more than 10σ above the
   LMC's ~0.02 mas is a foreground star sharing the Cloud's apparent
   motion, and keeps its own distance.
3. **Bounded-scope cutoff** at 50,000 pc — a row still beyond LMC depth is
   unmodelled extragalactic per the framing above, and fails the build.

Ordering is non-commutative. [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) runs first because its
posterior is well-calibrated everywhere the Galactic-density prior is
valid; the LMC kinematic layer runs second so it can override B-J on
the ~110 rows where B-J's smooth prior fails (B-J has no LMC).
If LMC ran first, B-J would clobber the kinematic snap back onto its
intermediate-wrong posterior because LMC stars carry Gaia source_ids
that B-J's map covers. The cutoff runs last so it acts on the refined
distance, not the catastrophic input.

Future Magellanic-system or M31 layers will sit alongside the LMC
kinematic layer (same sky-cone + bulk-PM identification pattern and
parallax-consistency veto, distinct anchor distances) and bump the
cutoff as each new modelled population enters scope.

**[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) DR3 distance override (Layer 1).** AT-HYG's `dist` for
the ~98% G_R3 majority is Gaia DR3's naive `1 / π` parallax inversion —
unbiased only when parallax S/N is high. For low-S/N parallaxes (the
distant luminous stars that dominate the visual scene's outer
volume) the inverse-parallax estimator catastrophically fails:
its sampling distribution has a long tail to large distances, and a
handful of supergiants end up at 9–14 kpc instead of their true
2–5 kpc. [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) (CDS I/352)
publishes Bayesian distance posteriors for every Gaia (E)DR3 source with a parallax that
combine the parallax likelihood with a Galactic-density prior; the
photogeometric variant additionally combines the prior with G and BP–RP
photometry. The parallax-zero-point bias documented in
[Lindegren 2021](/data/papers/index.md#lindegren2021) is applied upstream in B-J's own pipeline, so we consume the posteriors directly without
applying a separate correction. At high S/N the posterior collapses
onto the likelihood (well-measured stars don't move); at low S/N it
collapses onto the prior (catastrophic outliers get pulled back to
plausible disc distances). This is the principled fix and we apply it where
the underlying distance actually is a Gaia inverse-parallax estimate
— i.e. records the parallax cascade placed by their own DR3 parallax
(`gaia_dr3_inversion`; [Consumed by](/data/bailer-jones/README.md#consumed-by)
owns the gate). For those records we take the [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) distance (photogeometric `r_med_photogeo`
preferred, geometric `r_med_geo` as fallback when photogeo is absent, and
alone for a star its own dust dims, whose G and colour are not its own: [Dust-dimmed stars](/scripts/catalog/photometry/README.md#dust-dimmed-stars));
position follows as the direction-cascade unit vector × the new distance
([Driver astrometry](#driver-astrometry--at-hyg-precision-findings-and-the-direct-sourcing-decision)). Brightness needs no separate correction here:
absmag is derived once, from the cascade's V at whatever distance the
whole override stack settled on, so a star placed at a new distance and
*lit* for the old one is unreachable rather than guarded against.

Rows whose `dist_src` is `HIP` / `GJ` / `N` / `OTHER` are deliberately
excluded from the override even when they also carry a Gaia DR3
source_id: their catalogued distance is a Hipparcos parallax, a
Gliese–Jahreiß nearby-star value, or a curated entry from another
source, all of which are reliable at the close distances they
typically cover. Overriding them with B-J would be a silent
regression — when the Gaia parallax for a close, bright star has
low S/N (a not-uncommon failure mode for very bright stars in DR3),
B-J's posterior collapses onto its Galactic-density prior tail at
10–40 kpc and pushes a well-known nearby star out by 1–2 orders of
magnitude. The override fires for ~99.5% of Gaia-inverse-distanced
AT-HYG rows; the residual 0.5% are source_ids absent from the
[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) publication and keep their AT-HYG values. The override
also rescues ~15 stars previously dropped at filter (3): catastrophic
parallax inversions whose Bayesian distance is < 50 kpc.

**The override is at its DR3 ceiling — don't re-probe.** A 2026-05
audit walked every identifier chain for the residual: of the AT-HYG
rows with a source_id but no B-J posterior (~1.6k), the HIP-consistent
subset are genuine DR3 sources that [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) simply didn't publish
(2-parameter position-only solutions, which have no DR3 parallax to
invert — the paper covers every EDR3 source that has one), and none of the alternative source_ids recoverable through
the HIP or Tycho-2 cross-walks appear in B-J either. The empty-`gaia`
AT-HYG rows recover ~190 source_ids via the HIP cross-walk — worth having for cross-match keying, but zero of those unlock a B-J
posterior. Coverage next improves with Gaia DR4 and a B-J-successor
republication, not with more cross-walk work.

Data file: `data/bailer-jones/bailer-jones-dr3.tsv` (365,980 rows,
refreshed by `pnpm run refresh:bailer-jones`).

<a id="distance-override-validation-against-vaidman-et-al-2025"></a>**Distance-override validation against Vaidman 2025.**
[Vaidman 2025](/data/papers/index.md#vaidman2025)
publish a Bayesian recalculation of distances from Gaia DR3 and EDR3
parallaxes (whichever has the smaller penalised total uncertainty) for 132 Galactic
BA-type supergiants — exactly the failure-mode population the [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021)
override above is designed to rescue. The paper's appendix tables list
their adopted distance per star together with [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021)'s
median distance (the paper does not say which median; its values match
I/352's `r_med_photogeo` to 0.1% on 130 of the 131 stars present in
`bailer-jones-dr3.tsv`) and the parallax SNR each
decision rode on, an independent third-party reference set we use to
spot-check the override on a recurring basis.

The 132 rows live under CC BY 4.0 at
`data/distance-validation/vaidman-2025-supergiants.tsv` (provenance and
SIMBAD name-resolution recipe in `data/distance-validation/README.md`);
`pnpm run validate:distances` runs the comparison
end-to-end and reports the per-star fractional difference distribution
(median, 84th-pct, and top-5 disagreements) against the override's
[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) input. The harness is built to re-run on every distance-
source change — a DR4 [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) refresh, a switch to StarHorse or a
B-J successor, or any change to `build-catalog.ts`'s distance-priority
logic — so each migration gets a calibrated named-disagreements report
rather than a "trust the diff" sign-off.

**LMC kinematic distance refinement (Layer 2).** [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021)'s
Galactic-density prior has no LMC — so for AT-HYG's ~60 LMC
supergiants (HDE 268xxx range), the posterior peaks somewhere
intermediate (5–20 kpc) instead of the LMC's true ~50 kpc. Without a
second layer this regresses today's behaviour: a "line of stars
between MW and LMC in the intergalactic void". After the B-J override
fires we run a population-specific second pass: any row inside a 15°
cone of the LMC's PM dynamical centre (RA 78.76°, Dec −69.19°;
[van der Marel 2014](/data/papers/index.md#vandermarel2014)) whose proper motion lies within
±0.5 mas/yr of the gate centre (+1.85 mas/yr in RA, +0.20 mas/yr in
Dec — a rounded working value near the same paper's centre-of-mass
PM of μ_α* = 1.910 ± 0.020, μ_δ = 0.229 ± 0.047 mas/yr, well inside
the tolerance) has its `dist` snapped to the LMC's eclipsing-binary distance
(49.59 kpc, [Pietrzyński 2019](/data/papers/index.md#pietrzynski2019), shipped as 49.594; CDS
J/other/Natur/567.200), with
`absmag` recomputed from the new distance. ~54 rows are
flagged at LMC depth each build — close to the ~60 estimated from the
AT-HYG/Gaia source data. SMC, Sgr dSph, and other Magellanic-system
populations are too faint for AT-HYG's brightness cut today; the same
approach will extend when DR4 lands or AT-HYG goes deeper.

<a id="astrophysical-parameters-from-gaia-dr3-apsis"></a>**Astrophysical parameters from Gaia DR3 Apsis.** Apsis is Gaia DR3's
astrophysical-parameters pipeline
([Creevey 2023](/data/papers/index.md#creevey2023)). It publishes two independent
solutions per source: `gspphot` (photometric fit to BP/RP spectra +
parallax — [Andrae 2023](/data/papers/index.md#andrae2023)) and `gspspec`
(spectroscopic fit to RVS spectra —
[Recio-Blanco 2023](/data/papers/index.md#recioblanco2023)). Each emits (T_eff, log g, [M/H]);
gspphot additionally emits `A0` (line-of-sight monochromatic
extinction at 541.4 nm). A third Apsis module, ESP-ELS, classifies the
BP/RP spectra into a coarse spectral-type enum, `spectraltype_esphs`
(`O`, `B`, `A`, `F`, `G`, `K`, `M`, `CSTAR`) — the field is
named for ESP-HS but written by ESP-ELS
([Creevey 2023](/data/papers/index.md#creevey2023), Sect. 6.1.3). The archive
column also carries `unknown` (3,327 rows of `data/gaia/gaia_dr3_apsis.tsv`),
a value the paper's tag list does not include.

Stellata pulls all seven Apsis floats plus the ESP-ELS spectral-type
enum per Gaia DR3 source_id into `data/gaia/gaia_dr3_apsis.tsv` and
writes them per record into the binary at offsets 52–79 (see
[Binary catalog format](/src/catalog-format/record/README.md#binary-catalog-format-publiccatalogbini--manifest)). Coverage: ~99.6% of
AT-HYG rows that resolve to a Gaia DR3 source_id match an Apsis row;
~85% have a non-null T_eff in at least one of gspphot or gspspec. That
last number is the population the renderer's colour LUT path can re-
key from the [Ballesteros 2012](/data/papers/index.md#ballesteros2012) B-V relation to Apsis-direct T_eff;
the ~15% gap (typically faint Tycho-only stars without high-S/N BP/RP
photometry, plus hot O/B stars where gspphot doesn't converge) falls
back to spectral-class T_TABLE.

Three downstream paths consume Apsis directly:

- **Stellar colour calibration** uses Apsis T_eff as the intrinsic
  temperature when available — see [Star colour calibration](/docs/science-stellar-modelling.md#star-colour-calibration)
  and [Per-star intrinsic Teff routing](/docs/science-stellar-modelling.md#per-star-intrinsic-teff-routing) for the
  six-tier resolver and why Apsis
  beats [Ballesteros 2012](/data/papers/index.md#ballesteros2012)(B-V) here (gspphot fits include `A0` explicitly,
  so dust reddening composes downstream without double-counting
  extinction).
- **Spectral classification fall-through** uses ESP-ELS's
  `spectraltype_esphs` enum as the second tier after SIMBAD sp_type.
  Letter-only — no subclass or luminosity class — but anchors the
  colour ramp where SIMBAD missed.
- **Future multi-star refinements** (mass-ratio refinement for giants
  using direct log g; geometric occlusion photometry using direct
  T_eff for limb-darkening) read the per-record Apsis floats without
  a binary-version bump.

A `NaN` cell at any of the seven Apsis float offsets is the canonical
absent sentinel; consumers test with `Number.isNaN(x)`.

**Known cross-match completeness artefact.** Filter (1) above is the
load-bearing one: AT-HYG can only emit `x0`/`y0`/`z0` for a Tycho-2
star when that star's Gaia DR3 distance lookup succeeded, and Gaia DR3's
crossmatch success rate is *spatially non-uniform* — Gaia scans the sky
in great-circle strips with overlapping caustics, and DR3's footprint
has visible cutoffs along the ecliptic plane. The result is that
contiguous patches of Tycho-2 stars get distances (and survive into our
binary) while adjacent patches don't. Those boundaries surface in the
rendered scene as axis-aligned rectangular regions of denser, fainter
stars — invisible at a limiting magnitude of ~9 or brighter (the Tycho-mag population is
filtered out anyway), increasingly obvious from there to `all` at
mag 15. A denser ingest that inherits this population will likely
make the rectangles *more* prominent before they smooth out, since the
Tycho+Gaia-DR3 composite rows are the bulk of the new population.
Treatment (filter by source, wait for Gaia DR4, or live with it) is
deferred until a denser-than-mag-11 ingest makes the call necessary.

The driver swap carried the artefact forward verbatim: the inherited spine
enumerated exactly the rows AT-HYG's cross-match luck admitted. The spine
retirement is the first thing to change its shape — the membership manifest
admits every IV/25 Tycho-2 star the AT-HYG subset's HD link defect had
dropped ([§ 3.1](/docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)), which is a selection on what the
frozen primaries publish rather than on whether a Tycho row found a DR3
distance. Whether that dilutes the rectangles or sharpens them is a
measurement nobody has taken; it is not what the additions were made for.
The completeness phase's Gaia-native magnitude pull selects on `V` and is a
third selection function again. Judging any of them is a job for the parity
ledger every membership change runs through ([Parity](/docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change)).

Implementation: `scripts/catalog/build-catalog.ts` (filters live in `readStars`,
binary schema in the `pack*` helpers); see `scripts/README.md` for
the per-record byte layout and the GCVS / CCDM cross-match passes that
run after the row read.

## Driver astrometry — AT-HYG precision findings and the direct-sourcing decision

Research record (2026-07) answering: should per-star positions come
from HIP2 + Gaia DR3 directly rather than AT-HYG's tabulated columns?
Trigger: AT-HYG stores `x0`/`y0`/`z0` at ~3 decimal places (a 0.001 pc
≈ 206 AU grid), which put Sirius A and B ~100 AU apart across two
pipelines that had derived the same star from different columns.

**Finding 1 — the truncation is upstream formatting of derived
columns, and it is not the real problem.** The classic-IDs subset
carries field values identical to the full AT-HYG (upstream
`data/subsets/README.md`), so the truncation is AT-HYG's own
tabulation, not our subsetting. The same rows print `ra`/`dec` at 8
decimal places and `dist` at 4 (a 1e-4 pc ≈ 20.6 AU radial grid);
1,901 of the 1,903 HIP-distanced rows reproduce `dist = 1000/plx`
from the [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007) HIP2 file we already commit, to the printed 4 dp
exactly. Full-precision *columns* are therefore recoverable without
any new data source. The real problem is provenance, below.

**Finding 2 — AT-HYG's `x0/y0/z0` is internally inconsistent with its
own printed `ra`/`dec`, tangentially, in proportion to proper
motion.** Recomputing xyz from each row's printed (ra, dec, dist) and
comparing against the stored xyz: ~6% of rows disagree beyond the
combined column-rounding bound. The residual is almost purely
tangential (radial medians sit below the dist-column quantum) and
scales with the row's PM — the implied time offsets spread broadly
(quartiles ≈ 11–31 yr), so this is a position-source mismatch, not a
single epoch bug. Worst cases reach tens of arcsec: 40 Eridani (Keid,
5 pc, PM 4.1″/yr) is ~20″ inconsistent *within its own row*. Direct
comparison against Gaia DR3 5p positions (local
`gaia_dr3_astrometry.tsv`, J2016 back-propagated to J2000) shows the
stored xyz is ~1.5″ (median, high-PM rows) from Gaia truth as well —
the xyz column matches no single (source, epoch) pair we tested. It
is a merge artifact without recoverable provenance. Corroborating:
the multiple-star pipeline independently found AT-HYG's printed
ra/dec to be mixed-epoch (HIP-sourced rows empirically at J1991.25,
Tycho/GJ rows near J2000 — [Stage 2](/scripts/binaries/resolve/README.md#what-each-tier-decides)).

**Finding 3 — the current build splits the catalogue into two
position regimes, and the bright famous stars are in the worse one.**
The [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) override already recomputes xyz from printed ra/dec
for the ~310.4k rows it fires on, so those carry Tycho-2-grade
(~10–100 mas), mixed-epoch tangential positions at full column
precision — including, for high-PM stars, silently *replacing* the
stored xyz with a position up to arcsec-different. The 2,888 rows the
override skips (`dist_src` HIP / GJ / G_R2-without-B-J) keep the raw
~206 AU-grid xyz — and that set is exactly the Gaia-saturated bright
population: 116 stars brighter than mag 3, including Sirius, α Cen,
Vega, Capella, Procyon, Betelgeuse, and nearly every multi-star
showcase system.

**Precision floor.** Stated per viewing distance (closest realistic
viewpoint, not Sol — a camera can sit inside any of these systems):

- *Per-component multi-star placement* (camera at ~0.005 pc): the
  binding requirement is **consistency** — every pipeline must derive
  a star's position from the same source, epoch, and math, or
  companions land ~100 AU from their primaries as Sirius did.
  Absolute truth is bounded by measurement error anyway (HIP2's
  σ_plx = 1.58 mas on Sirius is ±2,300 AU radially, 1σ); chasing
  absolute AU-accuracy is not meaningful, matching representations is.
- *Tangential accuracy* (pickbox alignment, OBSERVE-mode sky
  positions, PM propagation base): Tycho-2-grade ~1.5″ typical /
  tens-of-arcsec worst-case fails a sub-arcsec pickbox today; Gaia
  5p (~0.02–0.05 mas) and HIP2 (~1 mas) pass with orders of margin.
- *The float32 container is the hard floor.* `catalog.bin` stores
  xyz as float32 parsecs, so absolute-position resolution degrades
  with distance from Sol: ulp ≈ 0.05 AU at 2.6 pc, ~1.6 AU at
  100 pc, ~13 AU at 1 kpc, ~800 AU at 50 kpc. Absolute coordinates
  can never encode 1–100 AU binary geometry beyond ~100 pc, no
  matter how good the source astrometry — per-component placement
  must stay *relative* (sep+PA / orbital elements anchored on the
  primary record, as companion promotion already does). Source
  precision beyond ~1 mas buys nothing the container can keep.

**Decision — re-source the direction, keep the distance stack, and leave
membership out of scope. Implemented in
`scripts/catalog/distance/direction-cascade.ts`.** This was a decision
about *astrometry only*, and it holds unchanged: directions and distances
are resolved per record from Gaia / HIP2 / printed sources keyed on
`gaia_source_id`, so nothing here depends on which catalogue decides the
row set. Membership was explicitly deferred rather than settled — the
research above found no astrometric reason to re-drive it, and the later
catalogue-accuracy decision that AT-HYG *does* leave the driver seat is
`docs/catalog-driver.md` (see the framing at the top of this file). The
direction cascade is what that swap inherits, not something it revisits.
Each row's *sky direction* is resolved at build time through the same
trust cascade the
multiple-star pipeline already implements
(`scripts/binaries/astrometry/routes-pure.ts`), sharing its thresholds. The three
tiers below are that research's snapshot; the shipped cascade has since grown
Tycho-2, CNS5, SIMBAD and curated tiers in place of the printed one, and
[Direction resolution](/scripts/catalog/distance/README.md#direction-resolution) is the live table
with the per-tier counts:

1. **Gaia DR3 5p** (ra, dec at J2016.0, the scene epoch — no
   propagation) for every row that resolves to a source_id with usable
   astrometry — ~310.6k rows (~99.2%), mas-grade or better, including
   ~10k NSS-flagged rows whose `gaia_source` astrometry is the
   centre-of-mass refit.
2. **HIP2 [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007)** (ra, dec at the Hipparcos catalogue epoch J1991.25 — [ESA 1997](/data/papers/index.md#esa1997), p. xv — PM-propagated forward to
   J2016.0) for the Gaia-saturated bright set — 2,509 rows with no
   usable Gaia parallax, plus 138 whose Gaia-vs-HIP2 PM disagrees by
   > 50 mas/yr on either axis (orbit-corrupted 5p PM).
3. **AT-HYG printed ra/dec as-is** for the residual (30 rows,
   including Sol; ξ UMa is the canonical case — no Gaia source,
   HIP 55203 excluded from HIP2 as orbit-corrupted).

Distance is resolved the same way, from a parallax this build pulls
first-hand: an ordered cascade over Gaia DR3, HIP2, CNS5, [Gliese 1991](/data/papers/index.md#gliese1991)
V/70A and bibcoded SIMBAD values settles which parallax a record
inverts, and the [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) → LMC-kinematic → cutoff stack above
then overrides that inversion where its own gate fires. A record no
tier reaches is a ledgered [§ 6.1](catalog-driver.md#61-record-parity) drop rather than a silent keep of a
printed cell. The tier order, the two precision constants, and why
the residual drops rather than degrading are
`scripts/catalog/distance/parallax/README.md`; the override stack is
[Multi-layer distance refinement](/scripts/catalog/distance/refinement/README.md#multi-layer-distance-refinement).
Every row's xyz is `direction × distance` computed
in float64 and written float32; the stored `x0/y0/z0` columns are
no longer consumed. Both build pipelines derive every shared star
from the same astrometry files, closing the consistency gap by
construction. **J2016.0 is the scene epoch** — Gaia DR3's native epoch,
adopted catalogue-wide ([Reference epoch](/data/README.md#reference-epoch-and-proper-motion)) so the
Gaia-dominant corpus needs no propagation and only the shrinking HIP2 /
AT-HYG minority advances; the binary pipeline mirrors the same
`CATALOG_SCENE_EPOCH` in `scripts/binaries/multiples/multiples-rows-pure.ts`. Epoch
propagation is the RV-free linear space-motion form (tangent-basis
advance + renormalise): exact in cos δ, <0.002″ error at Barnard's-scale
PM over the 24.75 yr HIP2→J2016 interval (Gaia routes are a zero-Δt
no-op); perspective acceleration (≤0.15″ worst case) is deferred to
current-epoch propagation, which consumes the same resolved (position,
PM, RV, parallax) tuple and composes on top of this cascade.

The sky-position regression corpus
(`scripts/catalog/validate/sky-position-corpus.tsv`) pins Barnard's,
Kapteyn's, Groombridge 1830, 61 Cyg A/B, and Keid (Gaia tier-1) plus
Sirius and Vega (tier 2, HIP2-propagated 24.75 yr) against their
J2016.0 positions, and ξ UMa's tier-3 printed position. At the J2016.0
scene epoch the Gaia tier is a zero-Δt no-op, so it is a
placement/tier-routing pin; the propagation formula (tangent / sign /
cos δ) is exercised by the HIP2 tier and pinned independently against
SIMBAD J2000 in `direction-cascade.test.ts`. Gaia DR4 slots in as a
source-file swap inside the same cascade ([Refreshing data when DR4 / new AT-HYG lands](/scripts/refresh/README.md#refreshing-data-when-dr4--new-at-hyg-lands)).

## Current-epoch star positions — space-motion propagation to `t`

Design record (2026-07) answering: how do catalog stars leave the
J2016.0 snapshot and track the scene's time base `t`, the way
planets and binary orbits already do? The time readout claims the
scene renders "the moment being rendered"; today that claim holds
for the solar system and binary orbital motion but not for the
~390k catalog star positions, which sit frozen ~10 years stale. The
error is concentrated exactly in the stars users recognise and
focus on — the high-PM nearby neighbours (drift table:
[Reference epoch and proper motion](/data/README.md#reference-epoch-and-proper-motion); worst case
Barnard's Star at ~1.8 arcmin from the J2016.0 base).

**Position baseline.** Post-direction-cascade ([Driver astrometry](#driver-astrometry--at-hyg-precision-findings-and-the-direct-sourcing-decision)
above), every record's position is J2016.0 *by construction* — Gaia
DR3 5p at its native J2016.0 (no propagation), HIP2 propagated
J1991.25 → J2016.0, or AT-HYG printed ra/dec as-is for the 30
residual rows (including Sol). The old "AT-HYG says J2000 but HIP
rows are empirically J1991.25" ambiguity is resolved upstream of
this design; propagation starts from a clean epoch. This runtime
advance therefore starts from J2016.0, not J2000.0.

**Velocity sources.** Route per row through the same trust cascade
the direction resolution uses, so position and velocity always come
from the same solution:

1. **Gaia DR3 5p PM** (`pmra` = μ_α*, `pmdec`, mas/yr) — on 311,129
   of the 315,050 pulled source_ids (98.8%);
   `data/gaia/gaia_dr3_astrometry.tsv` already carries the
   columns.
2. **HIP2 PM** for the rows the cascade routes to HIP2 (2,509
   without usable Gaia parallax + 138 PM-discrepant) —
   `data/hipparcos/` [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007) columns already committed.
3. **AT-HYG `pm_ra`/`pm_dec`** (mas/yr, 98.9% coverage,
   merge-artifact provenance) for rows with neither, else **zero**.
   Rows with no PM from any source stay at J2016.0 — that residual
   is a few hundred faint distant stars whose drift is
   sub-arcsecond per century, plus Sol, which carries no PM row and
   so correctly stays fixed at the origin; exact per-tier counts
   get pinned in `build-counts` at implementation time.

**Radial velocity requires no new pull.** AT-HYG's `rv` column
(km/s) is non-zero on 267,093 rows (84.2%), and its `rv_src` is
`G_R3` on 258,297 of those — it already *is* Gaia DR3 RVS data,
with small HYG-legacy (7,995) and other (~800) tails. Use it
directly where present, zero otherwise. Adding `radial_velocity`
to the astrometry-catalog refresh schema is a DR4-transition
upgrade, not a prerequisite. RV barely moves the needle visually
(Barnard's −110 km/s changes its distance ~0.6% per century) but
costs nothing to include, and matters at scrubber timescales.

**Propagation math.** Linear space motion in the equatorial
Cartesian frame `catalog.bin` uses:

```
v   = v_r·û + d·MAS_TO_RAD·(μ_α*·ê + μ_δ·n̂)     [pc/yr]
p(t) = p(J2016) + v·(t − 2016.0)                  [pc, t in Julian yr]
```

with `û` the unit direction, `ê`/`n̂` the local east/north tangent
basis (`equatorialTangentBasis`, the basis `directionAtEpoch` in
`src/astro-core/equatorial-basis.ts` advances along), `d` the final
stack distance, and `v_r` in pc/yr via 1 km/s = 1.0227×10⁻⁶ pc/yr.
μ_α* is the cos δ-applied rate — never divide by cos δ. This is uniform
space motion, the rigorous epoch-transformation model of
[ESA 1997](/data/papers/index.md#esa1997) Vol. 1 Sect. 1.5.5; in Cartesian form the `v_r·û` term
carries perspective acceleration exactly, wherever a row has an RV.
Deliberately omitted: the light-time terms
[Butkevich 2014](/data/papers/index.md#butkevich2014) add, which exceed 0.1 mas over 100 yr for
at least 33 Hipparcos stars (p. 1).

**Decision — runtime propagation at load-time granularity, not a
build-time epoch bump.** A build-time advance to a fixed epoch
(e.g. 2026.0) was rejected: it goes stale by construction (rebuild
to stay current), still contradicts the time readout, and cannot
compose with the planned time scrubber (`stellata-nmu`). Instead:

- `catalog.bin` v8 appended per-record `vx/vy/vz` `float32` pc/yr
  (bytes 84–95, stride 84 → 96 after the v7 `sid`; +3.9 MB ≈ +15%).
  Positions stay
  J2016.0 — the scene epoch convention and every existing
  regression corpus remain valid.
- At startup, immediately after catalog load, one pure pass
  advances `catalog.positions` to `getT()` (float64 math, float32
  write-back; ~390k rows, milliseconds). Every consumer downstream
  — the `iPosition` instance buffer, hover picking, focus/warp
  targets, constellation lines, binaries baselines, eclipse
  photometry — inherits current-epoch positions *coherently by
  construction*, with zero per-frame cost and zero shader change.
- **Scrubber-time re-advance.** The pristine J2016.0 positions are
  snapshotted at load and kept immutable; whenever the model clock
  crosses a 1/20-Julian-year bucket (worst catalog PM drifts ~0.5″
  per bucket — sub-pixel at any reachable framing), the same pure
  pass re-runs off that baseline into `catalog.positions`, the
  local-frame buffer rebuilds, and `iPosition` re-uploads. Each
  epoch is an idempotent function of the bucketised `t`, so scrubbed
  views reproduce exactly across sessions and URL restores. When a
  star is focused the camera, orbit target, and in-flight transition
  pose caches translate by the focal's space-motion delta (the same
  follow contract the focal-frame ride uses for orbital drift), so
  the NDC pin survives the move. A per-frame GPU path (per-instance
  velocity attribute) stays available as an escalation and reads the
  same velocity columns; not needed at scrub cadence.
- **Load-epoch caches stay put.** The Sol-distance machinery
  (`distSol` values, the `iDistSol` filter attribute, and the
  sorted-by-distance scan index) is built once at load and *not*
  refreshed on re-advance — the GPU distance filter and the CPU pick
  window read the same load-epoch values, so they stay mutually
  consistent, and the worst star moves < ~3 pc over the whole
  clamped scrub range (visible only as a slightly stale distance
  filter edge for stars within that bound of the slider values). The
  core-mask scan window widens by the load-computed worst-case drift
  bound so a star that drifted toward the camera still enables the
  mask. Per-star dust extinction is likewise not recomputed: maximum
  drift is sub-voxel for the [Edenhofer 2024](/data/papers/index.md#edenhofer2024) grid.

**Scrub-range clamp — what moves with `t`, and why nothing fades.**
The model clock is clamped to the [Standish 1992](/data/papers/index.md#standish1992) ephemeris window
(3000 BC – 3000 AD, `docs/science-solar-system.md`); the scrubber
pins at the bound with its rate intact.
Within that window every layer is honest without hide/fade machinery:
planets are arcsecond-faithful inside 1900–2100 and within [Standish 1992](/data/papers/index.md#standish1992)'s
published budget outside it ([Planet positions](/docs/science-solar-system.md#planet-positions));
stars carry real 3D space
motion (linear propagation degrades gracefully — arcminute-faithful
to ~±1 kyr, worst-case ~1° for Barnard's-class PM at the window
edges); constellation figures and chart mode read the live positions
array and deform with the stars; GCVS pulsation phase and binary
orbits already run on `getT()`. The layers with no kinematics in
their source data — molecular clouds, dust, Milky Way volume,
galactic grid, Local Group wireframes, heliopause — are *genuinely
static* on a ±3 kyr scale (Milky Way rotation shifts kpc-scale
structure by < 1 pc; cloud morphology evolves on 10⁵–10⁶ yr), so
rendering them fixed is physically correct, not a frozen lie. The
misleading-freeze problem this epic once contemplated only exists at
≥100 kyr offsets, which the clamp — forced anyway by the ephemeris
and linear-PM validity — never exposes. Known limitation: Tier-3
pairs whose members both measured a motion shear under deep scrub
([Composition with binary orbital motion](#composition-with-binary-orbital-motion)).

**Time base.** `Stellata.getT()` → Julian epoch years via
`(JDE − 2451545.0) / 365.25`. Single source of truth — never
`Date.now()` ([Single source of truth](/docs/authoring-patterns.md#single-source-of-truth-for-time--camera-state--world-offset)).

<a id="composition-with-binary-orbital-motion"></a>**Composition with binary orbital motion.** Members of a pair get
one shared *systemic* velocity: the barycentric blend
`v_sys = (1−q)·v_primary + q·v_secondary` when both members carry
their own PM (this cancels the orbital contamination in
per-member Gaia PMs to first order — the barycentre is what moves
linearly), else whichever member has one. Because
`BinaryOrbitField` places a Tier-1/2 secondary at
`primary + baseDiffPc + ΔR(t)` from the Kepler *elements alone*
(never `abs[s] − abs[p]`; [Tier mapping](/src/client/binaries/README.md#tier-mapping)),
the rendered relative offset — its baseline caches and
eclipse photometry's `baseDiff` — is invariant under the advance
*regardless* of the members' baked velocities; orbital motion stays
owned by the Kepler layer with no double-counting and no field-code
change. The velocity coherence therefore matters only for **Tier-3
static** companions (which the field skips): a promoted companion
with no own PM must ride its system or it freezes at `v=0` and
shears. The build delivers that (mint-time inheritance, then
[System motion](/scripts/catalog/companions/post-passes/README.md#system-motion)
for any member still without one) plus the blend for renderable-orbit
pairs. A Tier-3 pair whose members both measured a motion keeps both,
so it still shears: 3,286 of the 14,030 Tier-3 pairs differ, and at
the clock's limits half of those change separation by over 0.11′, 1%
by over 4.5′ and the worst by 256′ (2026-12-29). One shared velocity
for them is `stellata-zau1`. (This resolves the anchor-seam question
tracked as `stellata-nmu.4`: v1 is the CPU-baseline scheme at load
granularity; the GPU-attribute scheme remains the documented
escalation.)

**Validation.**

- Pure-math vitest: tangent-basis sign conventions (pole-adjacent
  and RA-wrap cases — the ecliptic-pole sign-flip bug class),
  mas/yr and km/s unit conversions pinned with `toBe`.
- Current-epoch corpus: Barnard's (HIP 87937), Kapteyn's
  (HIP 24186), Groombridge 1830 (HIP 57939), 61 Cyg A/B, Proxima
  (HIP 70890), Lacaille 9352 propagated to a fixed test epoch and
  pinned ≤1″ against published positions (SIMBAD/Gaia propagated
  to the same epoch), driving the same pure advance function the
  runtime uses — the natural extension of the sky-position corpus
  (`scripts/catalog/validate/sky-position-corpus.tsv`) to a second epoch.
- Systemic-velocity invariant: for every `has_orbit` pair,
  `v_primary === v_secondary` exactly.
- `build-counts`: per-tier velocity-source routing counts pinned.
- Manual smoke: focus Barnard's Star, compare OBSERVE-mode sky
  position against a current-epoch chart.

