# Reference data

Frozen external catalogues + per-source data files consumed at build
time. One subfolder per upstream source. Per-source provenance,
schema, refresh recipe, and consumers live in each folder's README;
this file carries only the cross-folder policies.

## Per-source folders

| Folder | Topic |
|---|---|
| [`classic-ids/`](classic-ids/README.md) | Frozen CDS HD/HR/Bayer/Flamsteed/GJ cross indexes + the source_id-keyed overlay joined from them. |
| [`flamsteed/`](flamsteed/README.md) | Flamsteed's 1725 catalogue as [Wagman 1987](/data/papers/index.md#wagman1987) accounts for it: his count per constellation and the stars behind his missing numbers. |
| [`errata/`](errata/README.md) | The errata register: errors in published catalogues, generated from the correction files, with what was verified and reported (NOT external data). |
| [`membership/`](membership/README.md) | Pipeline-derived membership manifest (`build:membership`): **the record build's membership term**, its [§ 6.1](/docs/catalog-driver.md#61-record-parity) component and parked ledgers, and the binding review queue. |
| [`lineage/`](lineage/README.md) | The generated, append-only list of record-lineage reason codes every pipeline decision is coded from (`pnpm run lineage:codes`). |
| [`iau-wgsn/`](iau-wgsn/README.md) | IAU WGSN approved names + glyph-bearing designations (the naming authority) + the derived keyed tables. |
| [`bailer-jones/`](bailer-jones/README.md) | [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) Bayesian distance posteriors. |
| [`gaia/`](gaia/README.md) | Gaia DR3 — cross-walks, astrometry, NSS orbits, Apsis, and the `G ≤ 11` magnitude term of membership. |
| [`hipparcos/`](hipparcos/README.md) | Hipparcos CCDM cross-reference + HIP2 reduction. |
| [`tycho2/`](tycho2/README.md) | Tycho-2 mean positions + per-star mean epochs, PM, BT/VT — the first-order source for TYC-bearing rows Gaia misses. |
| [`wide-binaries/`](wide-binaries/README.md) | [El-Badry 2021](/data/papers/index.md#elbadry2021) wide-binary candidates with each pair's chance-alignment ratio. |
| [`gliese/`](gliese/README.md) | [Gliese 1991](/data/papers/index.md#gliese1991) V/70A printed Johnson V + B−V, spectral type, parallax — the first-order source behind every `mag_src=GJ` cell. |
| [`henry-draper/`](henry-draper/README.md) | The Henry Draper catalogue and its first extension ([Cannon 1918](/data/papers/index.md#cannon1918)): the magnitudes, spectral type and position it prints for each HD number. |
| [`gcvs/`](gcvs/README.md) | GCVS 5.1 variable-star catalogue + cross-IDs. |
| [`dust-dimmed/`](dust-dimmed/README.md) | Hand-curated published temperatures, brightnesses and one distance for the R CrB stars and FG Sge. |
| [`wds/`](wds/README.md) | Washington Double Star + ORB6 visual binary orbits. |
| [`msc/`](msc/README.md) | Tokovinin's Multiple Star Catalog, MSC ([Tokovinin 2018](/data/papers/index.md#tokovinin2018)) multiple-star hierarchies, orbits, per-component data. |
| [`sb9/`](sb9/README.md) | SB9, the Ninth Catalogue of Spectroscopic Binary Orbits ([Pourbaix 2004](/data/papers/index.md#pourbaix2004)) — published orbits with one or both stars' velocity amplitudes. |
| [`simbad/`](simbad/README.md) | SIMBAD sample, per-source sp_type, bibcoded values, WDS↔Gaia cross-IDs. |
| [`binaries/`](binaries/README.md) | Pipeline-derived `multiples.tsv` (output of `build:binaries`). |
| [`distance-validation/`](distance-validation/README.md) | [Vaidman 2025](/data/papers/index.md#vaidman2025) BA-supergiant Bayesian distance reference set. |
| [`stellarium/`](stellarium/README.md) | Stellarium modern sky culture (HIP-indexed constellation lines). |
| [`local-group/`](local-group/README.md) | [Pace 2025](/data/papers/index.md#pace2025) LVDB dwarf snapshot + hand-curated structural overrides. |
| [`molecular-clouds/`](molecular-clouds/README.md) | [Zucker 2020](/data/papers/index.md#zucker2020) / [Zucker 2021](/data/papers/index.md#zucker2021) cloud distances + 3D skeleton extents. |
| [`local-bubble/`](local-bubble/README.md) | [Pelgrims 2020](/data/papers/index.md#pelgrims2020) Local Bubble inner-surface HEALPix map (dust-wall distance). |
| [`dust/`](dust/README.md) | [Edenhofer 2024](/data/papers/index.md#edenhofer2024) 3D dust map (resampled voxel grid + particle field). |
| [`bc03/`](bc03/README.md) | [Bruzual 2003](/data/papers/index.md#bruzual2003) SSP colour / mass-to-light tables (Chabrier IMF). |
| [`horizons/`](horizons/README.md) | JPL Horizons planet RA/Dec + deep-time vector truth sets for the ephemeris regression corpora, plus Earth's orientation across the model clock. |
| [`eclipse-canon/`](eclipse-canon/README.md) | NASA GSFC Five Millennium Catalog rows ([Espenak 2009a](/data/papers/index.md#espenak2009), [Espenak 2009b](/data/papers/index.md#espenak2009lunar)) — named solar / lunar eclipses, 1983 BC to 2928 AD, as an independent check that the model produces the event and not just the positions. |
| [`ephemerides/`](ephemerides/README.md) | JPL Horizons osculating-element tables for the nine planets across 1900–2100. |
| [`probes/`](probes/README.md) | JPL Horizons heliocentric state vectors for the five Sun-escape deep-space probes. |
| [`textures/`](textures/README.md) | Planet surface/cloud equirect maps + Saturn-ring radial profile (frozen sources + built artifacts). |
| [`papers/`](papers/README.md) | Citation audit — every paper the tree cites, its identifiers, and the checksum of the private PDF copy it is verified against (the PDFs themselves are never committed). |
| [`sid/`](sid/README.md) | Stellata ID registry — append-only SID ledger + stored same-as edges (NOT external data; see docs/sid.md). |
| [`stamps/`](stamps/README.md) | The committed record of every pull's and bake's last run, which the build checks them against (NOT external data). |

## Frozen external data

External scientific catalogues in Stellata's pipeline (stellar, ISM,
nebular, exoplanetary, …) are committed under `data/` and read from
disk at build time. The build does NOT fetch from the network — no
`requests.get`, `urllib`, `astroquery`, or `fetch` calls participate
in `pnpm run build` or the Python preprocessors.

Why: the build keeps working long-term even when external sources go
offline, change schemas, or move URLs. Refresh from upstream is an
explicit, manual, infrequent step in
[`scripts/refresh/`](../scripts/refresh/README.md), not a build
dependency.

**"Manual" scopes the build, not the operator.** It means no refresh is
wired into `pnpm run build` — not that a pull is unavailable mid-session.
Agents run these targets directly, so a frozen table missing a column is
a re-pull to execute rather than a design constraint:
`scripts/refresh/README.md` [Who runs a
refresh](/scripts/refresh/README.md#who-runs-a-refresh).

LFS coverage is per-folder via `.gitattributes`; a folder with no line there
is on regular git, its files being small, as are `textures/`'s sub-megabyte
colour maps and ring strips.
The threshold is per-file, not per-folder: `textures/` keeps its small
artifacts on regular git while its multi-megabyte `*.webp` normal maps
ride LFS alongside the `src/` originals.

When adding a new external source:

1. Fetch once (manually or via a one-shot helper) and commit the
   raw file under a new `data/<source>/` folder. Write its
   `README.md` in the same PR — provenance, schema, consumers,
   refresh recipe.
2. Files over ~1 MB ride Git LFS — add the `data/<source>/*.{tsv,csv,…}
   filter=lfs …` line to `.gitattributes`.
3. Document the source URL, retrieval date and its origin's licence in [Data sources](/SCIENCE.md#data-sources)
   and add the row to the per-source README's *Provenance*
   block.
4. Build scripts read from `data/<source>/<file>`. They do not hit
   the network.
5. Write the fetch as a `refresh:<source>` pull
   ([scripts/refresh](/scripts/refresh/README.md)), never part of
   `pnpm run build`.

## Correcting a catalogue

A file that corrects, overrides or rules on what a catalogue prints feeds the
[errata register](errata/README.md): an override or disposition row states whose
fault it is in its [`fault`](errata/README.md#the-fault-column) column, and
`errata-coverage.test.ts` fails on a hand-kept table that neither feeds the
register nor is exempt with a reason.

## Licences of catalogue tables

VizieR sets no licence of its own. [CDS's rules](https://web.archive.org/web/20251218180444/https://cds.unistra.fr/vizier-org/licences_vizier.html)
(archived 2025-12-18) make its data free to use "in a scientific context",
citing the authors and publisher, and leave commercial use to the terms of
each table's origin. Take the first of these that exists:

1. the licence line in the table's ReadMe, read at
   `https://vizier.cfa.harvard.edu/ftp/cats/<table>/ReadMe`;
2. the licence on the authors' own release of the table, which the paper
   names: a Zenodo or Dataverse record, or the German Astrophysical Virtual
   Observatory (GAVO);
3. the policy of the journal that published it, or of the archive that
   serves it.

What each settles for the tables here, read 2026-12-28:

| Step and origin | Terms |
|---|---|
| 1. ESA (Hipparcos and Tycho Catalogues `I/239`, Tycho-2 `I/259`, and Gaia, pulled from ESA's own archive) | CC BY-NC 3.0 IGO: [Hipparcos](https://www.cosmos.esa.int/web/hipparcos/catalogues), "Credit: ESA"; [Gaia](https://www.cosmos.esa.int/web/gaia-users/license), "ESA/Gaia/DPAC"; [ESA's terms](https://www.cosmos.esa.int/web/esdc/terms-and-conditions) want a request to data.licences@esa.int before any use that "directly or indirectly generates a financial gain" |
| 2. Authors' releases: CNS5 `J/A+A/670/A19`, Bailer-Jones `I/352`, El-Badry 2021 (pulled from Zenodo) | CC BY 4.0 |
| 2. Authors' releases: Zucker 2020 `J/A+A/633/A51`, Zucker 2021 (not on VizieR) | CC0 1.0 |
| 3. *A&A*, article not open access: `I/311`, `IV/25` | [EDP Sciences](https://www.edpsciences.org/en/authors/copyright-and-licensing): copyright transferred to the publisher or the journal's owner; permission needed to share or adapt |
| 3. AAS journals (*AJ*, *ApJ*, *ApJS*), before 2021-10-11 and not gold open access: MSC `J/ApJS/235/6` | [AAS copyright](https://journals.aas.org/article-charges-and-copyright): cite the publication; permission is through IOP Publishing. Later articles are CC BY |
| 3. *Journal for the History of Astronomy*, no open licence: [Wagman 1987](/data/papers/index.md#wagman1987), transcribed by hand | the publisher's, SAGE: Crossref's record of the paper lists only a text-and-data-mining licence (read 2027-01-02); SAGE's own policy is unread |
| None of the three: `III/135A` (read 2027-01-02), `IV/27A`, `V/50`, `V/70A`, and SB9 `B/sb9`, whose tables *A&A* describes but did not publish | none stated; CDS's scientific-use rule is all there is |

Each folder's README names its table's origin and terms. What the files built
from them are under: [The built catalogue files](/README.md#the-built-catalogue-files).

## Reference epoch and proper motion

Every stellar layer is a **J2016.0** snapshot — Gaia DR3's native
reference epoch, adopted catalogue-wide so the Gaia-dominant corpus
needs no propagation and only the small HIP2 / Tycho-2 / CNS5 / SIMBAD
minority advances (see [Driver astrometry](/docs/science-catalog-ingestion.md#driver-astrometry--at-hyg-precision-findings-and-the-direct-sourcing-decision)). The solar system is the
only "now" layer in the scene. Epoch (position *time*) is distinct from
frame *orientation*: all layers share ICRS axes (the J2000.0 equinox),
which are time-independent — only the epoch at which positions are
measured moved to J2016.0.

### Per-layer epoch

| Layer | Epoch | How |
|---|---|---|
| Stars (catalog.bin xyz) | J2016.0 by construction | Sky directions are resolved per row through the Gaia DR3 5p → HIP2 → Tycho-2 → CNS5 → SIMBAD → curated cascade and PM-propagated from each source's native epoch to the J2016.0 scene epoch at build time (`scripts/catalog/distance/direction-cascade.ts`; the epoch is `CATALOG_SCENE_EPOCH` in `src/catalog-format/record/catalog-pure.ts`). Gaia routes (~99%) are native J2016.0 — a zero-Δt no-op; HIP2 (J1991.25) advances 24.75 yr; Tycho-2 advances each coordinate over its own mean epoch, CNS5 over the row's own `pos_epoch`, SIMBAD over 16 yr from J2000. The printed-cell tier is retired — every tier is now a first-order catalogue we pulled ourselves ([§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)) — and the per-route pins run `placement.direction.gaia-5p` … `placement.direction.curated`, with `no_position` — a row no tier states — parked on the [§ 6.1](/docs/catalog-driver.md#61-record-parity) ledger rather than dropped. **No mixed-epoch position is left**: the 3 Tycho-2 rows with no mean solution state `ra_icrs` at J2000 and advance on the PM the rescue cascade reaches them with, like every other tier. See [Driver astrometry](/docs/science-catalog-ingestion.md#driver-astrometry--at-hyg-precision-findings-and-the-direct-sourcing-decision). |
| Binary companions (multiples.tsv → catalog.bin) | J2016.0 by construction | `scripts/binaries/multiples/multiples-rows-pure.ts` `positionPc` PM-propagates every component's position from its native epoch to `CATALOG_SCENE_EPOCH`, mirroring the single-star cascade, so a promoted secondary's baked xyz shares its primary's epoch and the static relative sep/PA is the pair's true J2016.0 geometry. |
| GCVS variables | n/a (period + amplitude only) | We never consume GCVS positions; the variable rides on its record via the HIP/HD cross-match, so position inherits J2016.0 transitively. |
| Hipparcos CCDM | n/a (flag-only) | We consume `MultFlag` only, never position. |
| Constellation stick figures | n/a (HIP-indexed) | Stellarium's polylines reference HIP IDs; geometry deforms to wherever the catalogue places the figure stars, so the line endpoints inherit J2016.0 transitively. |
| Local Group dwarfs | J2000.0 | [Pace 2025](/data/papers/index.md#pace2025) LVDB's `ra`/`dec` are J2000.0; the hand-curated overrides (LMC, SMC, M31, M33, Sgr dSph) likewise. Extragalactic distances are large enough that arcsecond-scale tangential drift over decades is invisible, so the 16 yr offset from the stellar scene epoch is immaterial. |
| [Edenhofer 2024](/data/papers/index.md#edenhofer2024) dust | n/a (spatial grid in ICRS) | The voxel grid is ICRS-axis-aligned, so it shares orientation with everything else. Dust drift over decades is sub-pixel at the grid's 1.25 kpc / 512³ resolution. |
| Solar system | Live UTC each frame | No committed positions — the renderer evaluates elements per frame at the model clock, converted to TDB. Frozen JPL Horizons element tables ([`ephemerides/`](ephemerides/README.md)) across 1900–2100; the inlined [Standish 1992](/data/papers/index.md#standish1992) series outside them. |

### J2016.0 is the wire epoch; the runtime advances to `t`

`catalog.bin` ships positions at the fixed J2016.0 scene epoch AND a
per-star space-motion velocity (`vx/vy/vz`, pc/yr) resolved through the same
trust cascade as direction (Gaia DR3 / HIP2 PM primary), falling to a
designation-keyed rescue cascade where that tier states no motion
(`scripts/catalog/distance/pm-rescue/README.md`), plus a radial term from the
rv cascade. At load the runtime advances every
position to the model clock — `p(t) = p(J2016) + v·(t − 2016)`,
`src/client/loaders/epoch-advance-pure.ts`, run once before the scene
builds so hover / focus / constellation lines / binaries all inherit
current-epoch positions ([Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t)). The
wire stays J2016.0 (stable regression corpus, no rebuild to stay
current); the epoch a viewer sees is `getT()`.

### The staleness the advance corrects

The J2016.0 wire baseline is ~10 years behind now; the load-time advance
closes that gap. For most stars (PM < ~100 mas/yr) the correction is
sub-arcsec — invisible — but the high-PM neighbours below were visibly
mis-located before the advance and now track the current epoch (offsets
are the drift the advance removes, roughly 40% of the pre-J2016 values):

| Star | PM (″/yr) | Drift corrected at J2016 + 10.5 yr |
|---|---|---|
| Barnard's Star | ~10.36 | ~109 ″ ≈ 1.8 arcmin |
| Kapteyn's Star | ~8.67 | ~91 ″ ≈ 1.5 arcmin |
| Groombridge 1830 | ~7.05 | ~74 ″ ≈ 1.2 arcmin |
| Lacaille 9352 | ~6.90 | ~72 ″ ≈ 1.2 arcmin |
| 61 Cygni A | ~5.28 | ~55 ″ ≈ 0.9 arcmin |

Within-session drift after the load-time advance is invisible
(~0.001″/h); scrubber-time re-advance for deep-time scrubbing is
`stellata-nmu.5`.
