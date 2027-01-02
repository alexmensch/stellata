# SB9 — the Ninth Catalogue of Spectroscopic Binary Orbits

Three TSVs from VizieR `B/sb9`: published orbits of binaries seen by the
Doppler shift of their lines, with the velocity amplitude of one star (K1) or
of both (K1 and K2). K1 / (K1 + K2) is a pair's mass ratio q, the
secondary's share of the total mass.

```
sb9_main.tsv    One row per system (4,079): J2000 position in degrees,
                `comp` (which component of a multiple the orbit belongs to, as
                `Aa,Ab`), each star's magnitude with its band and
                spectral type, and `name`: the HIP where there is one
                (2,709 systems).
sb9_orbits.tsv  One row per published orbit (5,099), `orbit` numbering them
                within a system: period, T0, e, omega, K1, K2 and V0 with
                their errors and flags, residuals, observation counts, grade,
                and the bibcode of the paper.
sb9_alias.tsv   SB9's names for each system (20,806), mostly repeating `main`'s
                among them, each after a prefix: `GAIADR2`, `GAIADR3`, `HD`,
                `HIP`, `BD`, `GCVS`, `TYC`, …, or `Misc` for 1,086 others.
```

`seq` joins the three; `seq` 4079 has no orbit. A triple star is two systems, told apart by `comp`.

## Flags

`<x>_flag` is `a` where the author assumed the value and did not fit it: 218
periods, 616 eccentricities, 643 omegas, 79 V0s and two K2s. **An assumed
velocity is no evidence of a mass.** It is `>` where the error is larger than
the value (one e, one K1). `<x>_uncertain` is `:` where the value is
uncertain.

**A K1 or K2 of 0 is no measurement**, and carries no flag: K2 on 11 orbits,
each with no velocity of star 2 observed (`n_rv2` 0), and K1 on one (`seq`
3817). Read as a velocity, it would put a pair's q at exactly 1 or 0.

`t0_kind` is 0 where T0 is the time of periastron; any other number says T0
is some other event, an eclipse say (982 orbits). It is empty on 32, 30 of
which have a T0: which event is not stated.

## Reading an orbit

- **SB9 lists a system's several published orbits, not the best one**
  ([Pourbaix 2004](/data/papers/index.md#pourbaix2004)), and `orbit` is not a
  ranking. `grade` runs 0 (poor) to 5 (definitive) and is empty on 2,637
  orbits, most of the newer ones among them.
- **Star 1 is set per orbit**, by the paper the orbit comes from. It can
  differ from WDS's or the MSC's primary, from the star `main`'s `sp1` types,
  and between orbits of one system. ο Leo (`seq` 580): `sp1` is the A5V star,
  and K1 / (K1 + K2) is 0.538 on orbit 1 and 0.469 and 0.470 on orbits 2 and
  3. Of the 264 systems with two or more orbits giving both velocities, 18
  have that ratio on both sides of 0.5 by over 0.01. A correction is keyed on
  `seq` and `orbit`.

## What VizieR rounds

Against the catalogue's own `orbits.dat`
(`https://vizier.cfa.harvard.edu/ftp/cats/B/sb9/`, read 2026-12-29):

- **Period, T0, their errors, omega and its error are exact.** VizieR displays
  the first four at 4 decimals but stores them whole, and the pull writes the
  stored value ([FITS replies](/scripts/refresh/pull/fits/README.md#fits-replies)).
- **Velocities and residuals hold 2 decimals, e and its error 4**, because
  VizieR stores them so. That rounds 382 K1s, by at most 1.9 % (`seq` 2452,
  0.265 km/s to 0.26), and 144 K2s, by at most 0.12 %. An e of 0 can be one
  below 0.00005.
- A position in degrees holds 5 decimals, 0.02″ at most from the printed
  sexagesimal.

**An error of 0 is no measured error**: rounded to 0 here, or already 0 in
`orbits.dat`.

## Provenance

- **Citation**: [Pourbaix 2004](/data/papers/index.md#pourbaix2004).
- **VizieR**: `B/sb9` (`main`, `orbits`, `alias`), over
  `scripts/refresh/pull/tap/tap-pure.ts`'s `VIZIER`: CDS, or a mirror of it when
  CDS is unreachable. The stamp (`data/stamps/refresh-sb9.json`,
  `answeredBy`) names which answered.
- **Edition**: VizieR's revision of 2024-04-22; its orbits last changed on
  2023-10-02 (the catalogue ReadMe's History).
- **Retrieved**: 2026-12-29.
- **Licence**: none stated by its origin. The ReadMe and
  [SB9's introduction page](https://web.archive.org/web/2023/http://sb9.astro.ulb.ac.be/intro.html)
  name no licence or copyright, and the A&A article describes the tables
  without printing them. CDS's rule is all there is: free to use in a
  scientific context, citing the authors
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).

## Consumed by

`build:binaries`' mass ratio of an orbit pair, from stellata-hooj.17.9.30 on.

## Refresh

`pnpm run refresh:sb9` → `scripts/refresh/vizier/refresh-sb9.ts`
([Whole-table VizieR pulls](/scripts/refresh/vizier/README.md)).
