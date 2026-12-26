# Stage 4 — orbital elements, in TypeScript

The TypeScript Stage 4 of the binaries pipeline: one orbit per
`DecomposedPair` Stage 3 returned (`../astrometry/`), from ORB6, Gaia DR3 NSS
or the MSC, keyed by its pair. The NSS conversion here is also what Stage 3's
NSS inner-pair synthesis gates on; `../build-binaries.ts` calls it. What each
route's gate decides, what each NSS solution type constrains, the
Thiele-Innes algebra and why the photocentre's a0 is never the relative orbit's
a: [What each route decides](#what-each-route-decides); each pair's source and
the candidates passed over as the `orbits` lineage stage:
[Orbits lineage](#orbits-lineage).

## Files in this area

```
scripts/binaries/orbits/
  nss-elements-pure.ts (+ test)  OrbitElements and its a (OrbitA,
                                 measuredA, measuredAu); thieleInnesToCampbell;
                                 nssToCanonicalElements; nssInRegime, the
                                 detectability regime (P < 3 yr or a0 < 1″).
  nss-fixture.ts                 Test-only: tiFromCampbell (the forward
                                 transform) and NSS row builders.
  catalog-elements-pure.ts       ORB6 and MSC rows as OrbitElements (the
    (+ test)                     unit codes, the T0 readings),
                                 pickBestOrb6 / pickBestMsc among one
                                 pair's rows, groupOrb6ByPair, and
                                 orb6OffsetAt, the
                                 secondary's (ρ, θ) an ORB6 orbit predicts
                                 at a date (../resolve/assignment/).
  select-orbit-pure.ts (+ test)  PairOrbit; selectOrbit, the cascade for
                                 one pair, and the candidates it weighed
                                 (orbitPassRules); MAX_SYSTEM_MASS_MSUN and
                                 the overweight-a withhold;
                                 nssSeparationConsistent and
                                 keplerSemimajorAxisAu.
  attach-orbits.ts (+ test)      attachStage4 (every pair's candidates,
                                 then selectOrbit), Stage4Result (each
                                 pair's OrbitDecision), orbitOf, orbitTally,
                                 stage4Rates.
  orbits-lineage-pure.ts         ORBITS_CODES, orbitsLineageLines,
    (+ test)                     orbitsCounts and ORBITS_INVARIANTS: the
                                 decisions as the orbits lineage stage
                                 (#orbits-lineage).
  stage4-report-pure.ts          The build-log line, read off the result.
```

## The shape of a result

`PairOrbit` is `none`, carrying nothing, or a route of `OrbitViaOnFile` with
its `OrbitElements` — a route with elements never coexists with a null
orbit. The routes, their order and what each carries (`hasElements`, the
legacy `regime`, whether Stage 6 estimates its missing q / ω / a) are one
table, `ORBIT_VIA_PROPERTIES` (`../multiples-record-pure.ts`);
`selectOrbit` walks `ORBIT_VIA_ON_FILE` in that order, weighing each route's
candidates — its best ORB6 row in the grade band, its best MSC row, and one
NSS row per distinct Gaia source on the pair's sides — the first to yield
elements winning. A route whose best row converts to nothing (an unreadable
period) falls through to the next. It returns the orbit beside every
candidate it weighed, each citing its own row: the one `chosen`, or the rule
that passed it over (`orbitPassRules`: the route's own gates in order, then `unreadable`), a
candidate below the winner being `outranked` unweighed.

`attachStage4` gathers each pair's candidates: its ORB6 rows by (WDS id,
components field), its MSC rows by its tokens with the secondary's WDS
truncation re-anchored (`canonicalCompLetter`), and its system's parallax
([System anchors](../astrometry/README.md#system-anchors)). The pair's
distance is its primary's parallax, else its secondary's, else that system
parallax: the distance a side with no measurement of its own is placed on
(`system_inherited`), so ORB6's and the MSC's angular `a` convert to AU on it
(ψ Ser Ba,Bb's 0.127″ at 14.8 pc) and the NSS separation gate projects ρ on
it. An a past the Kepler bound for `MAX_SYSTEM_MASS_MSUN` at its period
is withheld, the rest of the orbit kept: the elements' `a` turns from
`measured` to `withheld_overweight`, keeping the value (`OrbitA`), so every
reader chooses what a withheld a means (`measuredAu` reads it as none). It
can only mean a distance that is not the
pair's, a system anchor read off a discordant wide companion
(22329+5348 Aa,Ab's 567 AU on 1145 pc, 66,000 M☉) or a parallax of its own
that misfits. Stage 6 estimates it by Kepler from the period: on a visual
orbit at the pair's own q, no q leaving it unsized; on an estimating route
through that route's usual backstops, q defaulting to ⅓
([What each column carries](../multiples/README.md#what-each-column-carries)). An emitted periastron
epoch outside the plausible window (`../epochs-pure.ts`'s `isPlausibleT0Jd`,
1700–2600) throws in `selectOrbit`. The year and MSC readings refuse one, but
ORB6's `d` / `m` epochs and NSS's `t_periastron` are taken as stated, so a
refresh carrying one outside the window stops the build at Stage 4.

## Counts

The `orbit_*` keys, one per route, fold from the orbits stage's lines
(`orbitsCounts`, [Orbits lineage](#orbits-lineage)); `stage4Rates` derives
`nss_orbit_rate`, the NSS share of the pairs with elements, through the tally
module's `share`,
`no-denominator` when no pair has any; `stage4Report` logs it, `n/a` when
absent. The keys are held to the
committed count snapshot, as Stage 3's are
([Counts](../astrometry/README.md#counts)).

## Orbits lineage

`build:binaries` writes each pair's decision as the `orbits` lineage stage,
after `astrometry` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-orbits-stage)), from
`orbits-lineage-pure.ts` over the `Stage4Result`'s candidates. Rows are keyed
on the pair's founding row, the `pairs` stage's key
([Pairs lineage](../README.md#pairs-lineage)), with its `params` (each side's
letter, Gaia source and `hip:`), so trace reaches them from either side's
identifiers.

| Code | Written for |
| --- | --- |
| `orbits.source.<via>` | every pair, once, one code per `ORBIT_VIA` tag, underscores as dashes; its evidence is the chosen row, none for `none` or where that row is the key itself (an MSC inner pair) |
| `orbits.passed.<route>.<rule>` | each candidate the cascade passed over, one code per rule `orbitPassRules` gives the route; its evidence is the candidate's row |
| `orbits.a-withheld.overweight` | a pair whose chosen orbit's a was withheld as overweight, its `a_au` in `params`; its evidence is the chosen row |

`orbitsCounts` folds the `orbit_*` snapshot keys from the `source` codes.
`ORBITS_INVARIANTS` holds the four `unreadable` codes, an orbit row on file
that converts to no elements: none allowed but the two ORB6 non-visual rows
it names, STF 326 AB and BIL 5, whose rows state no period
([Invariants](/scripts/catalog/lineage/README.md#invariants)).

`ORBITS_LINEAGE_BUDGET` pins 1.3 MB and 2 s: 48,309 rows came to 1,117,812
bytes gzipped in 134–147 ms across two runs, neither diffing against a
baseline (2026-11-16).

## Conventions the outputs rest on

- **Ω is folded into 0 ≤ Ω < π**, ω turned by π with it: the algebra cannot tell
  the ascending node from the descending one, and the fold picks one
  orientation. ω then wraps into 0 ≤ ω ≤ 2π through astro-core's
  `pyMod` (`src/astro-core/angles.ts`): a zero remainder is +0, and an ω a
  rounding unit below zero comes out as exactly 2π (284 committed
  Thiele-Innes rows, none shipped today).
- **`t_periastron` counts days from J2016.0**, `GAIA_DR3_REF_EPOCH_JD`,
  derived from `../../catalog/distance/`'s `GAIA_DR3_REF_EPOCH`.
- **`a` is always null** for an NSS solution: Stage 6 estimates it from
  Kepler's third law.
- **A solution type `NSS_SOLUTION_TYPES` (`../load/gaia-pure.ts`) does not
  name converts to null**, and a row stating neither a period nor a
  Thiele-Innes quartet is outside the regime.
- **Ties**: among one grade band, the most recent ref year and then the
  first row; among MSC rows, the most complete and then the last. A source
  reaches this stage with one NSS solution, already picked
  ([Gaia NSS: one solution per source](../load/README.md#gaia-nss-one-solution-per-source)).

## What each route decides

Picks the most-trustworthy set of orbital elements per pair, then
converts to a canonical (P, T, e, a, i, ω, Ω, q) tuple. Routes
in `ORBIT_VIA`, in priority order:

| Route | When |
| --- | --- |
| `orb6` | ORB6 visual orbit with grade ∈ {1, 2, 3, 4, 5} (definitive → indeterminate). Best grade wins; ref-year secondary tiebreak. ORB6's `a` is the genuine relative A–B orbit, so this route outranks `gaia_nss`, where no solution type yields a relative semi-major axis (see the photocentre note below — Stage 6 estimates one for the non-visual routes). |
| `gaia_nss` | A component has an `nss_two_body_orbit` row, its pair partner is NOT a different resolved source (a distinct-source partner means the orbit is interior to the carrying component — Stage 3 re-homes it on a synthesized inner pair), the orbit is in Gaia's astrometric-detectability regime: `period < 3 yr` (`NSS_PERIOD_THRESHOLD_DAYS = 1095.75`) OR apparent photocentre semi-major axis `a0 < 1″` (`NSS_SEPARATION_THRESHOLD_MAS = 1000`), AND the pair's WDS separation isn't far too wide to be that orbit (`nssSeparationConsistent`). 95.8% of DR3 NSS rows pass the period gate; the few longer-period rows are picked up by the sub-arcsec branch. |
| `orb6_spectroscopic` | ORB6 grade ∈ {7, 8, 9} — non-visual fits: 8 = interferometric-visibilities-only, 9 = astrometric / spectroscopic per orb6text.html; grade 7 is undocumented there but the file's grade-7 rows are photometric / eclipsing orbits (YY Gem, EQ Tau, BX And) with real fitted elements. |
| `msc` | MSC compiled orbit, **sub-resolution pairs only** (WDS ρ = 0 or unmeasured). MSC compiles from the same primary sources the routes above curate, so it ranks below all of them; the sub-resolution gate keeps measured WDS placements from acquiring a compiled orbit that would add rows to [rule 4](/scripts/catalog/validate/invariants/README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor)'s `orbit.offset` count (`separation.tsv`), and makes the route safe for Stage 6's Kepler a-estimation (an estimate can only add motion). The spectroscopic-subsystem rows the route exists for (AR Cas Aa,Ab, ν Sco Aa1,Aa2) live on Stage 1-synthesized pairs, ρ = 0 by construction. MSC `t0` is a Besselian year when the period unit is years and JD−2400000 when it is days (Tokovinin 2018, /data/papers/index.md#tokovinin2018); `mscT0Jd` disambiguates by magnitude instead of reading the period unit, same window validation as `orb6T0Jd`. Maps to `regime` 3. |
| `none` | Visual-only pair with no orbital information on file. |

An NSS orbit is keyed to a Gaia **source**, not a WDS pair, so it can
leak onto the wrong pair when a saturated / blended primary shares its
source across several visual companions. The distinct-source gate stops
the leak only when the partner is a *different* resolved source; a
partner that shares the blended source or resolved to nothing slips
through. `nssSeparationConsistent` is the backstop: it projects the
pair's WDS ρ to AU at the system distance and rejects the orbit when that
exceeds `NSS_SEPARATION_SANITY_RATIO` × a Kepler upper-bound relative
semi-major axis (at `MAX_SYSTEM_MASS_MSUN`) for the NSS period — a
bound orbit's projected separation can't outrun its apastron. Sub-
resolution / synthesized inner pairs carry ρ = 0 and are exempt (the
orbit's true home). Canonical failure: υ⁴ Eri, where the 0.97-day inner
orbit was attaching to the 5.5″ and 49″ visual companions.

The Thiele-Innes → Campbell algebra for NSS TI-derived solution types
(`Orbital`, `OrbitalAlternative*`, `OrbitalTargetedSearch*`,
`AstroSpectroSB1`) is inlined in `thieleInnesToCampbell`
([Heintz 1978](/data/papers/index.md#heintz1978) / [Halbwachs 2023](/data/papers/index.md#halbwachs2023)
Appendix A). The ESA NSSTools package isn't a dependency — the closed form is ~10 lines and NSSTools has been
unmaintained since 2022.

The TI constants describe the **photocentre's** orbit around the
system barycentre, not the relative A–B orbit ([Halbwachs 2023](/data/papers/index.md#halbwachs2023)): the
recovered semi-major axis is `a0 = |q − β|·a_rel`, where
`q = M₂/(M₁+M₂)` is the secondary's mass fraction (the same q the
pipeline stores per pair) and `β = F₂/(F₁+F₂)` its flux fraction — so
a0 → 0 for near-equal-brightness pairs. Reconstructing `a_rel` needs a
mass ratio AND a flux ratio we don't reliably have per pair, so `a_AU`
is left `None` here; Stage 6's `orbitFields`
estimates it from Kepler's third law for the non-visual routes
([Stage 6](../multiples/README.md#what-each-column-carries)). The MSC restates
some of these solutions (a `note` opening `DR3 ` or `NSS `: `AORB`, `ASB1`), its
`a_arcsec` then the same a0; its reader types each a `relative` or
`photocentre` (`mscSemimajorAxis`, `../load/msc-pure.ts`) and the MSC route
converts only a relative one, leaving the rest to the same Kepler estimate. The plane angles `i` /
`Ω` are shared between the photocentre and relative orbits and
populate as-is; `ω` is the photocentre's, which sits π away from the
secondary's relative-orbit ω whenever the primary carries most of the
flux.

Eclipsing solution types
(`EclipsingBinary`, `EclipsingSpectro`) read inclination and
arg_periastron directly from the catalogue columns; `a` and Ω are not
recoverable from eclipse photometry alone and remain `None`.
Spectroscopic solution types (`SB1`, `SB2`, `SB1C`, `SB2C`) populate
arg_periastron only when stored.

ORB6's `P_unit` column carries the period unit (`y` = year, `d` = day,
`c` = century, `h` = hour, `m` = minute). The `a_unit` column carries
arcseconds (`a`) or milliarcseconds (`m`, with `M` accepted as a known
typo). Unknown unit codes are skipped — Stage 4 prefers `None` over a
guessed conversion that would silently land on the wrong scale.

The periastron epoch `T0` needs the same care, with a twist. Per
`orb6format.txt` its `T0_unit` code is `d` = truncated JD (the file
stores JD − 2,400,000, **not** a full JD — Algol Aa1,Aa2 carries
`41771.353` = HJD 2441771.353), `m` = MJD (JD − 2,400,000.5), or `y` =
fractional Besselian year. <a id="year-form-epochs"></a>**A year-form epoch — ORB6's `y` and
the MSC's year-valued `t0` — is read on the Julian formula**
(J2000 + (y − 2000) × 365.25 d, `jdOfJulianYear`), not the Besselian one
(`besselianEpochToJd`): −0.31 d at 1900, +0.47 d at 2000, +0.70 d at
2030, a fixed phase offset of that fraction of the period at every date
on the clock. The twist: ORB6 mislabels ~50 truncated-JD
epochs with the `y` flag (e.g. WDS 04227+1503 Aa,Ab stores
`59501.496 y` for a 4-day pair), and the year formula throws those out
past JD 2e7. `orb6T0Jd` therefore validates a `y` conversion against
a physically-possible epoch window (years 1700–2600, read the same way) and
retries the truncated-JD reading when it falls outside; unrecoverable
rows (and the non-conforming `c` / blank flags) get a `None` epoch and
place statically at the WDS observation epoch. `selectOrbit`
asserts every emitted `T_jd` stays inside the window — and since the `d` /
`m` flags and NSS epochs are taken as stated, a refresh carrying one outside
it stops the build there. A wrong epoch
isn't visible in a rendered orbit — baseline cancellation at
`sep_pa_epoch_jd` hides it — but it shifts the pair's configuration at
any *other* date, so conjunction / eclipse timing (Algol's minima
included) would miss published ephemerides without this normalisation.

The mass-ratio `q` rides through this stage when the solution states one, as
the `q = M₂/(M₁+M₂)` fraction the rest of the pipeline stores: Gaia NSS
`EclipsingSpectro`'s `mass_ratio` (M_S/M_P), and `SB2` / `SB2C`'s two velocity
amplitudes as K₁/(K₁+K₂); everything else gets `q = None` here and takes the best source
Stage 6 has ([The mass ratio](../masses/README.md#the-mass-ratio)).

The same `q` also feeds **systemic-velocity composition** for
proper-motion propagation. catalog.bin bakes a per-star space-motion
velocity ([Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t));
a bound pair's
members must share one systemic velocity or the runtime epoch-advance
shears a static (Tier-3) pair. `scripts/catalog/companions/companion-promotion.ts`
uses this `q` for the barycentric blend `v_sys = (1−q)·v_p + q·v_s` on a
lone renderable-orbit pair, and a promoted companion with no own PM
inherits its primary's velocity. **Full** systemic coherence for every
`binaries.bin` pair — keyed on the authoritative resolved pairing,
`planRecords` in `runtime-binaries-pure.ts` — is deferred to
`stellata-zau1`; v1 ships the promoted-companion + lone-pair subset.
