# Gliese — printed values for the nearby-star cohort

One TSV from VizieR `V/70A`, the whole catalogue.
[Gliese 1991](/data/papers/index.md#gliese1991) is the first-order source behind
every spine cell marked `mag_src=GJ`: [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)
routes the V cascade's bottom tier here for the GJ-bearing records
Tycho-2 does not carry.

```
gliese_v70a.tsv   3,803 rows from V/70A/catalog. Printed Johnson V (+ its
                  quality and reference flags), B−V, spectral type, the
                  weighted and trigonometric parallaxes, radial velocity,
                  HD, the B1950 position with the total proper motion and
                  its position angle, and the DM / Giclas / LHS / other
                  names. Every row carries a `vmag`.
```

## The astrometry and cross-name columns

`ra_b1950_deg` / `de_b1950_deg` are the catalogue's own B1950 equinox and
epoch coordinates, printed to 0.1 arcmin in declination and 0.1 min of time
in right ascension, so a position is good to ~6–10″. VizieR serves them as
degrees computed from that printing and declares them to 0.001° (`F8.3`),
the precision they are written at: at most 1.8″ from the computed degrees,
inside the printing's own grain. No cascade reads the place. `pm_arcsec_yr` and
`pm_pa_deg` are the total proper motion and its position angle. They
are the frozen witness the
binding review is measured against — a spine `gaia_source_id` only AT-HYG asserts, on a
GJ-keyed record, is kept where V/70A's position propagated to Gaia's epoch
and its proper motion match the Gaia source
(`data/membership/README.md`). The motion alone is also a value: the
proper-motion rescue both pipelines share reads it through
`glieseProperMotion` ([What reaches it](/scripts/catalog/distance/pm-rescue/README.md#what-reaches-it-and-where-it-goes)).
The four name columns (`dm`, `giclas`,
`lhs`, `other_name`) are the same review's cross-names. `parseGlieseTsv`
reads the four astrometry columns into `astrometryB1950`, null on the 51
rows missing any of them, for the
[positional witness](/scripts/catalog/membership/positional-witness/README.md#the-two-witnesses);
it reads none of the name columns.

## Why this table exists at all

The cohort it serves is small — **16 records** — and every other tier was
checked first. Tycho-2 has no row for them (they carry no TYC), Gaia no
photometry (no `source_id`, or one DR3 does not publish), Hipparcos no entry.
**SIMBAD holds no Johnson V for them either**: the nine that reach the values
pull carry fluxes in `B`, `J`, `H`, `K`, `R`, `g`, `r`, `i` and `G` and no `V`
at all, so this is not the bibcode policy biting and no re-pull would fix it.

Without this tier those rows lose their V, and V is a membership gate
(`spineDroppedNoVMagnitude`, pinned at 0) — so retiring the spine's printed
`mag` cell without it would drop 16 records rather than re-source them.

## The printed cell IS this table

Over all 16 rows the tier serves, `vmag` reproduces the spine's printed `mag`
cell **exactly** — zero rows differ at the printed precision. That is the
measurement saying `mag_src=GJ` was a transcription of this catalogue all
along, so the swap re-sources the value first-hand without moving it. The
same reduction covers the whole spine: all **<!-- count:inherited-spine/nonEmpty.gl -->3,147<!-- /count -->** `gl`-bearing spine cells
resolve here.

## The join key

`Name` is **not** unique — a resolved system carries one row per component, so
`Gl 559 A` and `Gl 559 B` are two rows while `Gl 165 AB` is one row covering
both. The key is `Name` + `Comp`, reduced to the bare number so the two sides
can meet: V/70A numbers its entries under four prefixes (`Gl` 1,745 · `NN`
1,388 · `GJ` 384 · `Wo` 285) where a record's own `gl` cell carries
only `Gl` / `GJ`. The GJ 3xxx and 4xxx numbers this tier exists for are
printed `NN nnnn`, so a prefix-sensitive key would miss every one of them.
The remaining row is the Sun, whose `Sun` name matches no prefix and so
indexes under itself — no record's `gl` cell reaches it.

Where the catalogue resolved a system into components and a record's cell
names none of them, the bare number answers with the **alphabetically first**
component, which the pull's sort (name, then component, by code unit) makes
stable across re-pulls rather than a function of row order. 403 numbers are in that shape;
no spine cell reaches one today (measured over all <!-- count:inherited-spine/nonEmpty.gl -->3,147<!-- /count --> `gl` cells, 2,566 of
them bare), so this decides nothing yet and would need revisiting if the
magnitude pull widens the cohort.

A record naming a component the catalogue never resolved falls back to the
system entry — `Gl 165A` reads the `Gl 165 AB` row — which is why a V from
this tier is a **system blend** (`vTierIsSystemBlend`). Both derived keys are
sound for what this tier serves: a blended V is what the fallback advertises,
and a parallax read off the system entry is a distance the components share.
A parallax and a motion place one star rather than blending several, so both
cascades read them through `lookupGlieseOwnRow`, which keeps only a row whose
`Comp` holds every letter of the cell (`Gl 165A` still reads `Gl 165 AB`), or
an unsplit row for a bare cell: `GJ 282C` never reads `Gl 282 A`.

## The parallax is half the column, and the other half is not astrometry

`plx_mas` is V/70A's **resulting** parallax, which is the trigonometric one
only sometimes. The catalogue states the rule itself: the resulting parallax
"is always the trigonometric parallax — if the relative error of the
trigonometric parallax is smaller than 14 percent", and "is the photometric or
spectroscopic parallax only if no trigonometric parallax is available or if the
standard error of the trigonometric parallax is considerably larger."

`n_plx` is how a row says which it did, and **every code the column carries
names a non-trigonometric value**: `r` a parallax from spectral types and
broad-band colours, `w` a photometric parallax for white dwarfs, `s` and `o`
photometric parallaxes from Strömgren photometry, `p` one from other colours.
A blank is the catalogue stating the resulting parallax IS the trigonometric
one. The split is close to even — 1,905 blank against 1,898 coded — so reading
the column unconditionally takes an estimate about half the time:

```
awk -F'\t' 'NR>1{c[$13]++} END{for(k in c) print (k==""?"(trigonometric)":k), c[k]}' \
  data/gliese/gliese_v70a.tsv
```

**So `parseGlieseTsv` tags every parallax with `trigonometric`** (`n_plx`
blank), and each consumer gates on the flag rather than on the value. An
estimate is **circular** for this build: a distance from spectral type and
colour, inverted and then used to derive the record's own absolute magnitude,
assumes the answer. The parallax cascade therefore ranks it as its own tier,
`gliese_photometric_plx`, below every measurement.

Verified against the catalogue's own statement rather than trusted: on the
1,905 blank rows `plx_mas` equals the row's `trplx_mas` on 1,898, and not one
carries a resulting parallax without a trigonometric one. The 7 that differ are
three resolved systems where the adopted value is the system's — still
trigonometric in origin. None of the 1,904 usable rows falls below the
cascade's S/N floor, and 312 sit in the 1–5 band it counts but ships.

`trplx_mas` is in the table and deliberately not the value read: its own error
column (`e_trplx`) is not in this slice, so gating on `n_plx` and reading the
resulting parallax keeps value and error bar from the same pair of columns.

## Provenance

- **Citation**: [Gliese 1991](/data/papers/index.md#gliese1991), *Preliminary
  Version of the Third Catalogue of Nearby Stars*, CDS `V/70A`.
- **VizieR**: `V/70A/catalog`, over `scripts/refresh/pull/tap/tap-pure.ts`'s
  `VIZIER`: CDS, or a mirror of it when CDS is unreachable. The stamp
  (`data/stamps/refresh-gliese.json`, `answeredBy`) names which answered.
- **Retrieved**: 2026-08-27; re-sliced 2026-09-06 with the astrometry and
  cross-name columns, same 3,803 rows; re-pulled from CfA 2026-11-15.
- **Licence**: none stated by its origin, the Astronomisches Rechen-Institut,
  Heidelberg ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)); cite
  [Gliese 1991](/data/papers/index.md#gliese1991).

V/70A is a completed 1991 publication, so upstream will not republish; the
successor is CNS5, which this repo already holds
(`data/classic-ids/cns5.tsv`) and which **publishes no Johnson V** — its
photometry is Gaia `G`/`BP`/`RP`, 2MASS `J`/`H`/`Ks` and WISE. That is why
the newer catalogue does not retire this one.

## Consumed by

- `scripts/catalog/gliese-parse.ts` → the V cascade's `gliese` tier
  ([The V cascade](/scripts/catalog/photometry/README.md#the-v-cascade)) and the parallax
  cascade's `gliese_plx` and `gliese_photometric_plx` tiers
  (`scripts/catalog/distance/parallax/README.md`). `vmag`, `bv`, `sp` and
  `plx_mas` / `e_plx_mas`, tagged by `n_plx`, are read; the parser adds a field per
  bead, the same terms as `data/simbad/simbad_values.tsv`.
- `scripts/binaries/astrometry/routes-pure.ts` → the same parallax tiers and
  the V/70A motion, for a WDS component
  ([The order is the catalogue's](/scripts/binaries/astrometry/README.md#the-order-is-the-catalogues)).
- `scripts/catalog/membership/seeding/v70a-cohort-pure.ts` → the records of the
  stars no Tycho-2 entry or HIP is, and the list of every row that founds none
  ([The V/70A cohort](/scripts/catalog/membership/seeding/README.md#the-v70a-cohort)).
- `scripts/catalog/spine/association-audit-pure.ts` → the GJ↔HD link of the
  spine's association audit ([The association audit](/scripts/catalog/spine/README.md#the-association-audit)),
  which is what `hd` is on the parsed row for.

## Refresh

`pnpm run refresh:gliese` (`scripts/refresh/vizier/refresh-gliese.ts`).
`--force` re-pulls when its record is fresh
([Freshness](/scripts/pipeline/README.md#freshness--one-mechanism)).
