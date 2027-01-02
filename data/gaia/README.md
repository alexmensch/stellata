# Gaia DR3 — cross-walks, astrometry, NSS orbits, Apsis

Per-Gaia-source pulls keyed on Gaia DR3 `source_id`. Together they
supply: HIP/Tycho cross-IDs (so non-Gaia identifiers reach the
DR3 source space); 5-parameter astrometry for resolved sources;
two-body orbital solutions from the NSS pipeline; `gspphot ∪
gspspec` astrophysical parameters (Teff, log g, [M/H], A0, GSP-Spec
spectral type enum); and the magnitude-bounded population that is
membership's second term.

```
gaia_dr3_hip_xmatch.tsv                ~3.7 MB, LFS. HIP → DR3 source_id.
gaia_dr3_tyc_xmatch.tsv                ~106 MB, LFS. Tycho-2 → DR3 source_id.
gaia_dr3_astrometry.tsv        ~68 MB, LFS. 5p astrometry +
                                       the solution type, the colour its
                                       fit used and ecl_lat (the
                                       zero-point's inputs) +
                                       radial_velocity{,_error} for every
                                       requested source_id (389,776
                                       rows) — tier 1 of the direction, rv, V
                                       and ci cascades, the G evidence the
                                       overlay gate and the membership
                                       derivation weigh, the parallax
                                       cascade's sibling tier, and the
                                       binaries' per-component astrometry.
gaia_dr3_magnitude_pull.tsv            ~220 MB, LFS. Every gaia_source row at
                                       G <= 11 (1,247,240) on the SAME schema
                                       as the astrometry pull — the
                                       magnitude term of membership
                                       (/docs/catalog-driver.md#1-the-driver-model), floor-
                                       agnostic below V <= 11. Not keyed on a
                                       request set: its selection is the
                                       magnitude bound itself.
gaia_dr3_nss_two_body.tsv              ~90 MB, LFS. NSS two-body orbits.
gaia_dr3_vari_cepheid.tsv              ~1 MB, LFS. Every DR3 Cepheid (15,021):
                                       pulsation periods and the time of a
                                       G-band maximum.
gaia_dr3_vari_rrlyrae.tsv              ~15 MB, LFS. The same for every DR3
                                       RR Lyrae star (271,779).
gaia_dr3_vari_summary.tsv              ~5 MB, LFS. Brightest and faintest G, BP
                                       and RP of every deep-population source
                                       in a DR3 table that gives a period
                                       (56,367), and which tables hold it.
gaia_dr3_vari_{eclipsing_binary,long_period_variable,ms_oscillator,rotation_modulation}.tsv
                                       1 MB at most, LFS. Those sources'
                                       frequencies (per day), or the rotators'
                                       period (days)
                                       (/scripts/refresh/gaia-request/README.md#variability).
gaia_dr3_apsis.tsv                     ~70 MB, LFS. gspphot ∪ gspspec
                                       Teff/logg/[M/H]/A0 + spectraltype_esphs,
                                       over the deep population (1,288,721).
gaia_dr3_gspc.tsv                      ~31 MB, LFS. Johnson-Kron-Cousins B and
                                       V synthesised from each source's BP/RP
                                       spectrum, + fluxes, flux errors and the
                                       per-band validated-range flag. 351,744
                                       rows, pulled against the astrometry
                                       request at 389,776 ids — the ci
                                       cascade's tier below the Table-5.9
                                       relation.
gaia_dr3_{astrometry,gspc,apsis,vari_summary}.asked.tsv  1 MB at most, LFS. What each
                                       table cannot say of the ids asked: those
                                       with no row and, for Apsis and the
                                       variability summary, those asked for by id
                                       (/scripts/refresh/pull/README.md#asking-only-for-new-ids).
gaia_astrometry_source_id_request.tsv     ~7.3 MB, LFS. The one astrometry
                                       source_id request — the classic-ID
                                       binding gate's candidates UNION the
                                       membership derivation's candidates UNION
                                       the binaries' Stage 2 candidates UNION
                                       the binding review dispositions' kept
                                       ids, 389,776 ids
                                       (scripts/catalog/astrometry-request/).
gaia_dr2_neighbourhood_request.tsv     ~100 KB, LFS. DR3 source_ids of the
                                       Gaia-only catalog stars (no HIP/HD/HR/GJ)
                                       — the SID DR-churn risk set, frozen at
                                       the 2026-07-06 build so the pull below
                                       stays consistent with it. Never
                                       regenerated: `pnpm run sid:risk-set`
                                       writes the next transition's request
                                       to build/sid/ (/docs/sid.md#61-procedure).
gaia_dr2_neighbourhood.tsv             ~320 KB, LFS. DR2 ↔ DR3 cross-match
                                       candidates for that risk set. NOTE:
                                       angular_distance is in mas, not the
                                       arcsec the best_neighbour tables use.
```

## Provenance

- **Mission citation**: [Vallenari 2023](/data/papers/index.md#vallenari2023) (Gaia DR3 overview).
- **Photometry citation**: [Riello 2021](/data/papers/index.md#riello2021) (Gaia EDR3 photometric content and
  validation).
  Its App. C, Table C.2 gives the
  `G − V` cubic in `BP − RP` the V cascade transforms through; DR3 ships EDR3's
  photometry unchanged, so the EDR3 calibration is the one that applies.
- **Synthetic-photometry citation**: [Montegriffo 2023](/data/papers/index.md#montegriffo2023)
  (Gaia DR3: The Galaxy in your preferred colours).
- **Upstream tables**: ESA Gaia Archive at
  https://gea.esac.esa.int/archive/.
- **Licence**: [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/gaia-users/license), credit "ESA/Gaia/DPAC"; ESA wants a
  request before any use that brings a financial gain
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).
- **Source tables** (queried via ADQL over the synchronous Gaia TAP
  endpoints — [Gaia TAP](/scripts/refresh/README.md#gaia-tap-synchronous-endpoints-only)):
  - `gaia_dr3_hip_xmatch.tsv` ← `hipparcos2_best_neighbour`.
  - `gaia_dr3_tyc_xmatch.tsv` ← `tycho2tdsc_merge_best_neighbour`.
  - `gaia_dr3_astrometry.tsv` ← `gaia_source` (queried by the
    deduped source_id request).
  - `gaia_dr3_magnitude_pull.tsv` ← `gaia_source` (same schema again,
    selected on `phot_g_mean_mag` rather than on a source_id list).
  - `gaia_dr3_nss_two_body.tsv` ← `nss_two_body_orbit`.
  - `gaia_dr3_vari_cepheid.tsv` ← `vari_cepheid`;
    `gaia_dr3_vari_rrlyrae.tsv` ← `vari_rrlyrae`. Both whole. `epoch_g`
    is a barycentric Julian Date less 2,455,197.5.
  - `gaia_dr3_apsis.tsv` ← `astrophysical_parameters` (gspphot ∪
    gspspec; scoped like the magnitude pull plus the astrometry request —
    [The deep population](../../scripts/refresh/magnitude/README.md#the-deep-population--a-bounded-leg-plus-a-request-leg)).
  - `gaia_dr3_gspc.tsv` ← `synthetic_photometry_gspc` (queried by the
    same source_id request the astrometry pull reads).
  - `gaia_dr2_neighbourhood.tsv` ← `dr2_neighbourhood` (the DPAC
    DR2→(E)DR3 cross-match, [Torra 2021](/data/papers/index.md#torra2021); queried by
    dr3_source_id).

## The floor is apparent magnitude, seen from Sol

`V <= 11` is **apparent** Johnson V — what a photometer at Sol measures — not
absolute magnitude and not a distance bound. It derives from Gaia's
*observed* `phot_g_mean_mag`, so interstellar dust is in it: the build
subtracts the Sol→star extinction when it derives `absmag`
([Why the build subtracts](../../scripts/catalog/distance/dust/README.md#why-the-build-subtracts)),
but membership is decided on the reddened value the archive publishes.

Catalogue completeness is therefore a Sol-centred bubble whose radius depends
on how luminous the star is, which is the shape worth holding rather than the
magnitude ([Camera-anywhere, any-epoch](/AGENTS.md#camera-anywhere-any-epoch--a-mental-model-rule)):

| Star | `M_V` | Complete to |
|---|---|---|
| supergiant | −7 | 39,800 pc |
| B main sequence | −1 | 2,512 pc |
| Sun-like | +4.8 | 171 pc |
| early M dwarf | +9 | 25 pc |
| mid M dwarf | +12 | 6 pc |

Dust shortens every row of that along a plane sightline, so the bubble is not
round either. The pulled population is accordingly dominated by distant
luminous stars rather than by the solar neighbourhood — by naive parallax
inversion **0.7%** of the <!-- count:membership-manifest/magnitudeTerm.rows -->1,247,240<!-- /count --> rows lie inside 50 pc and **72%** beyond
500 pc.

**Apparent is forced, not preferred.** Gaia is an apparent-magnitude-limited
survey, so no absolute-magnitude-complete population exists to select from: a
star nobody detected has no measured distance to convert. What follows for a
consumer is that "complete to `V <= 11`" is a claim about Sol's sky and never
about the modelled volume — moving the camera outward does not arrive
somewhere the catalogue stays complete around it.

**And the claim is made only over sources the V cascade can light.** That is
the third bound, and the one easiest to read as a gap: a record needs a place
*and* a brightness, so a source whose V no tier reaches is outside the domain
the completeness claim is quantified over rather than missing from inside it.
The catalogue's promise is what it can draw physically, never a row count — so
a star it cannot light is one it declines to invent, and [What the filter
keeps](#what-the-filter-keeps-and-what-falls-through-it) has the cohort that tests this.

## Why the floor carries no margin

`gaia_dr3_magnitude_pull.tsv` selects on `G` alone, at `G <= 11`, and that
is complete for a `V <= 11` floor with nothing to spare and nothing needed.

The V cascade's top tier is `V = G − f(BP−RP)`, `f` the [Riello 2021](/data/papers/index.md#riello2021) cubic
(`scripts/catalog/photometry/README.md`). **`f` is negative across its whole
validity range**, peaking at **−0.02680** at `BP−RP` 0.0331, so every source
the transform accepts has `V >= G + 0.0268`. A `V <= 11` source therefore
cannot carry `G` above **10.97208** — which is exactly the maximum the
archive reports over that population, and the count of `V <= 11` sources in
`11 < G <= 11.5` is **0** (ESA TAP, 2026-09-19). `{V ≤ 11} ⊂ {G ≤ 11}`,
strictly. `v-magnitude-pure.test.ts` pins the peak so a successor
calibration that turned it positive fails rather than silently shortening
the pull.

**The intuition a margin protects against is the wrong sign.** Gaia's `G`
passband is broader than Johnson V, so `G` is the *brighter* number, and the
pull over-reaches the floor rather than falling short of it: the filter in
`cns.5` drops the red rows whose `V` exceeds 11. Adding 0.5 mag of margin
would carry **725,768** rows past the floor — every one of them `V > 11` by
construction, and ~120 MB of LFS to hold them.

Moving the floor is a re-pull, not a redesign — which is the other half of why
no margin is warranted. A deeper floor first needs slice edges past G 11,
which the committed table cannot supply:
[Moving the floor](/scripts/refresh/magnitude/README.md#moving-the-floor).

### What the filter keeps, and what falls through it

Running the shipped `rielloVMagnitude` over every row — the function itself,
so this is the population the V cascade's top tier admits rather than a
restatement of the cubic:

| | rows |
|---|---|
| `V <= 11`, transform applies | **<!-- count:membership-manifest/magnitudeTerm.kept -->929,929<!-- /count -->** |
| `V > 11`, transform applies | <!-- count:membership-manifest/magnitudeTerm.above_floor -->312,475<!-- /count --> |
| no transformed V | <!-- count:membership-manifest/magnitudeTerm.no_v -->4,836<!-- /count --> |
| | <!-- count:membership-manifest/magnitudeTerm.rows -->1,247,240<!-- /count --> |

**<!-- count:membership-manifest/magnitudeTerm.kept -->929,929<!-- /count -->, not the 930,562 an ESA TAP count of the same population reports.**
The difference is exactly the **633** saturated rows that carry an in-range
colour: `calibratedPhotometry` refuses `G` below
`GAIA_PHOTOMETRY_SATURATION_G`, and a TAP predicate written as a colour range
alone does not. The gate is the authority — those 633 are among the brightest
stars in the sky and reach their V through the printed tier instead.

The <!-- count:membership-manifest/magnitudeTerm.no_v -->4,836<!-- /count --> rows no transform serves, against whether the membership term this
pull is unioned with ([§ 1](/docs/catalog-driver.md#1-the-driver-model)) already holds them:

| cohort | rows | of those, bound in the manifest |
|---|---|---|
| saturated, `G < 4` | 634 | 624 |
| `BP-RP > 5` | 3,250 | 211 |
| a band missing | 943 | 18 |
| `BP-RP < -0.5` | 9 | 2 |

**Only the saturated cohort is covered by a designation**, so completeness for
the other three rests on something else. For the red rows it rests on the
physics and holds: at `BP-RP` 5 the relation already gives `V ≈ G + 3.56`, so
every one of them is far past the floor however the extrapolation is read.
The **943** with no colour at all are the genuine residue — `G` 6.95 to
10.99992, no tier able to reach them, and 925 carrying no designation for a
printed tier to key on. `V >= G + 0.0268` does not bound them from above, so
`G <= 11` decides nothing about their floor membership.

**They do not enter, and no new rule decides that.** Membership is
`THE PRIMARIES' STARS ∪ MAGNITUDE PULL(V ≤ floor)` ([§ 1](/docs/catalog-driver.md#1-the-driver-model)), and the
magnitude term's predicate is a bound on V. A source carrying no V satisfies no
predicate over V, so 925 of these are never candidates — non-selection by the
term's own definition, not a drop the [§ 6.1](/docs/catalog-driver.md#61-record-parity) no-silent-drops rule speaks to.
Ledgering them would equally oblige ledgering the <!-- count:membership-manifest/magnitudeTerm.above_floor -->312,475<!-- /count --> rows the floor
excludes. The 18 that are manifest rows *are* candidates and route through the
existing park: `no_v_magnitude` is "a row placed but unlit ... and a record
needs both" (`../../scripts/catalog/distance/parallax/parked-ledger.ts`), and 8
of them sit in `data/membership/parked-ledger.tsv` today.

A park is a **presence event, not a retirement** (`docs/sid.md`), so these keep
their identity and reinstate unchanged when a release resolves the blend —
which is the same future `../../scripts/catalog/distance/parallax/README.md`
already names for its own blended cohort.

**Every one of them is the faint member of a close pair**, which is the fact to
hold rather than the magnitude: all 943 have another `G <= 11` Gaia source
within 5", median separation **1.82"**, against a **1.4%** base rate over a
G-matched control sample of rows that do have a colour. 940 of the neighbours
are brighter and 931 are themselves `V <= 11`. That is the BP/RP window — a few
arcsec across, against an astrometric field that resolves far finer — so a
companion inside it costs the source its spectro-photometry while leaving `G`
intact. Absence of colour here is a statement about a neighbour, not about the
star.

Two consequences that are easy to get backwards. They are **not** plane-crowded:
19.5% sit within `|b| < 5°` against the pull's own 19.71%, so this is local
blending and nothing a galactic-latitude cut would find. And the companion
promotion path does not already cover them — it mints from WDS rows
(`../../scripts/catalog/companions/README.md`), which name only **212** of the
943, so routing the rest there would be the same silent drop under another
name. 836 of the pairs have their primary in today's manifest, making this a
standing gap rather than one the floor move creates.

The record total that floor implies, what promotion and parking do to it, and
what the result costs on the wire are the build's, not this folder's:
[The record total the floor implies](../../scripts/catalog/membership/magnitude-term/README.md#the-record-total-the-floor-implies--measured).

## The GSPC validated-range flag — `1` means IN range

The archive publishes `b_jkc_flag` / `v_jkc_flag` as *"Flag indicating if
G mag and BP−RP color of the source lie in the validated range"* and
states no polarity. [Montegriffo 2023](/data/papers/index.md#montegriffo2023) Sect. 6.2 does: the flag *"has a value
of 1 if the G_BP−G_RP colour and G magnitude of the considered star are
within the ranges where standardisation and validation have been
performed. In practice, the X magnitude of a source with Xflag = 0 should
be considered as an extrapolation of the adopted standardisation."*

The paper gives no numeric box, so the region was measured against
`gaiadr3.gaia_source` (2026-08-15). `flag = 1` has sharp edges:

| axis | flag = 1 where | edge measured between | what sets it (Sect. 3.2) |
|---|---|---|---|
| `G` | ≳ 10.7 | the 10.50–10.75 and 10.75–11.00 bins | the BP/RP spectrometer configuration change at `G` ≈ 11.5 — onset of gates, window-class switch — which costs XP's *internal* calibration its millimag accuracy |
| `BP − RP` | −0.5 … ≈ 2.6 | the 2.5–2.6 and 2.6–2.7 bins | the Landolt/Stetson standard collections thin out past `BP−RP` ≈ 2 and disagree by 3–5% there |

(The faint side needs no bound — GSPC itself stops at `G` 17.65.)

**This catalogue is almost entirely outside that box**: 96% of it is
brighter than `G` 11, so only 7.0% of the pulled rows are flag-valid in
both bands, and **none at all** of the red rows the ci cascade needs. The
ci cascade therefore records the flag on the row and gates on a measured
colour bound instead — including what the bright edge above costs, which
is not only a standardisation matter ([Why the GSPC tier does not gate on the flag](/scripts/catalog/photometry/README.md#why-the-gspc-tier-does-not-gate-on-the-flag)).

Two more things the paper settles about this table, both worth not
re-deriving:

- **The S/N > 30 per-band cut is already applied upstream** (Sect. 6.2, Eq.
  21): a band whose `flux/flux_error` fails it ships no magnitude at all.
  Verified over all 565,505 magnitudes held here — none is at or below
  30 — so **the build needs no S/N gate of its own**. It is also why B is
  absent where V is present: B is the JKC band the cut bites hardest
  after U (≈87% of GSPC sources keep it).
- **The four flux columns ship unconsumed, by design.** The build reads
  the two magnitudes and the two flags and nothing else; `*_flux_error` is
  an absolute flux in W nm⁻¹ m⁻², so it is unreadable without `*_flux`
  beside it, and the pair is what a future magnitude-uncertainty consumer
  would need. They are also two-thirds of the file: `FLUX_DECIMALS` in the
  pull writes float32's own 7 significant digits, and the committed TSV
  predates that constant by two digits per cell — it narrows on the next
  refresh, which nothing needs to be scheduled for.
- **The JKC flux units are correct.** The paper's note-added-in-proof
  erratum — units should read Hz⁻¹, not nm⁻¹ — covers the **SDSS and PS1**
  flux fields only, and the `y_ps1` hockey-stick bug likewise. Neither
  touches the JKC columns pulled here.

## Consumed by

- `scripts/catalog/parse/pulsation-anchor/` — the two `vari_*` tables give
  Cepheids and RR Lyrae their time of maximum.
- `scripts/catalog/parse/gcvs/gcvs-index.ts` — `gaia_dr3_hip_xmatch.tsv` bridges the
  GCVS cross-reference onto `gaia_source_id`, so a record carrying no HIP
  still resolves a variable-star designation. It no longer backfills
  `gaia_source_id` itself: the record build reads each binding off the
  manifest column, where `build:membership` derived it from both cross-walks,
  CNS5 and SIMBAD through the binding gates
  ([Both gates weigh every candidate](/scripts/catalog/membership/binding/README.md#both-gates-weigh-every-candidate))
  — the
  membership generator and the classic-ID overlay build are the cross-walks'
  two resolution consumers, and the astrometry request reads both of their
  candidate sets plus the review dispositions' kept ids
  (`scripts/catalog/astrometry-request/README.md`). Also: Apsis
  Teff/logg/[M/H]/A0 + GSP-Spec
  `spectraltype_esphs` for the six-tier spectral resolver;
  `gaia_dr3_astrometry.tsv` as direction-cascade tier 1 and
  the NSS source_id set for the `gaia_nss_systemic` routing tag
  ([Direction resolution](/scripts/catalog/distance/README.md#direction-resolution)). That same
  table's `phot_{g,bp,rp}_mean_mag` columns are the top tier of the Johnson V
  cascade every record's absmag is derived from — 311,071 of 313,257 stars
  (`scripts/catalog/photometry/README.md`). `gaia_dr3_gspc.tsv` is the ci
  cascade's tier below the Table-5.9 relation, for the red and saturated
  rows the relation's colour bound excludes.
- `scripts/catalog/parse/read-stars-inputs.ts` and the binaries' Stage 1 —
  `gaia_dr3_tyc_xmatch.tsv` names the Tycho-2 entry of a close pair's star whose
  record carries no TYC
  ([Whose colour it is](/scripts/catalog/photometry/gaia-photometry/README.md#whose-colour-it-is)).
- `scripts/binaries/build-binaries.ts` Stages 1–4 — HIP/Tyc
  cross-walks, per-component 5p astrometry (the same
  `gaia_dr3_astrometry.tsv`), NSS orbital elements.
- `scripts/sid/dr-reconcile.ts` (`pnpm run sid:dr-reconcile`) — replays
  the request + neighbourhood pair as the [§ 6.2](/docs/sid.md#62-dr2dr3-dry-run-measured-2026-07-07) dry run;
  `scripts/sid/dr-reconcile-pure.test.ts` pins that classification
  end-to-end.

See [`scripts/catalog/README.md`](../../scripts/catalog/README.md)
and [`scripts/binaries/README.md`](../../scripts/binaries/README.md)
for the routing logic. [Data sources](/SCIENCE.md#data-sources) carries the
science-side rationale.

## Refresh

`pnpm run refresh:gaia-{hip,tyc,astrometry,nss,pulsators,apsis,gspc,variability,magnitude,dr2-neighbourhood}` →
[`scripts/refresh/`](../../scripts/refresh/README.md). DR4 transition
order is documented there. `refresh:gaia-magnitude` has no input beyond its
own magnitude bound, so it runs at any point in that order. The pulls that
read a source_id request file run after whatever writes it —
`refresh:gaia-gspc`, `refresh:gaia-variability`, `refresh:gaia-apsis` and
`refresh:bailer-jones` read the same `gaia_astrometry_source_id_request.tsv`
as the astrometry pull, so they share its ordering constraint:

- `refresh:gaia-astrometry` reads
  `gaia_astrometry_source_id_request.tsv`, so it must run **after**
  `pnpm run build:astrometry-request` — which reads both cross-walks, so it
  runs after `refresh:gaia-hip` / `refresh:gaia-tyc`.
- `refresh:gaia-dr2-neighbourhood` reads
  `gaia_dr2_neighbourhood_request.tsv`, a frozen snapshot of the
  Gaia-only risk set derived from a built `public/catalog.bin` +
  `public/search-index.json` (recipe in [DR2→DR3 dry run](/docs/sid.md#62-dr2dr3-dry-run-measured-2026-07-07)).
