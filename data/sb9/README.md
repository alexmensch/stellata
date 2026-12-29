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
sb9_alias.tsv   Every other name of a system (20,806): Gaia DR2 and DR3, HD,
                BD, GCVS, TYC, … each under its catalogue's prefix.
```

`seq` joins the three. A triple star is two systems, told apart by `comp`.

## Flags

`<x>_flag` is `a` where the author assumed the value and did not fit it: 218
periods, 616 eccentricities, 643 omegas, 79 V0s and two K2s. **An assumed
velocity is no evidence of a mass.** It is `>` where the error is larger than
the value (one e, one K1). `<x>_uncertain` is `:` where the value is
uncertain.

`t0_kind` is 0 where T0 is the time of periastron; any other number says T0
is some other event, an eclipse say (982 orbits).

## Reading an orbit

- **SB9 lists every published orbit, not the best one**
  ([Pourbaix 2004](/data/papers/index.md#pourbaix2004)), and `orbit` is not a
  ranking. `grade` runs 0 (poor) to 5 (definitive) and is empty on 2,637
  orbits, most of the newer ones among them.
- **Star 1 is whichever star SB9 lists first**, which can be the other one
  than WDS's or the MSC's primary: ο Leo (`seq` 580) lists the A5V star first
  and the F6II giant second.

## VizieR rounds the catalogue file

VizieR's tables hold fewer decimals than the catalogue's own `orbits.dat`:
velocities 2, periods, T0, e and omega 4. Its FITS reply gives a position in
degrees to 5 decimals, 0.02″ at most from the printed sexagesimal. Against that file
(`https://vizier.cfa.harvard.edu/ftp/cats/B/sb9/`, read 2026-12-28) it
rounds 382 K1s, by at most 1.9 % (`seq` 2452, 0.265 km/s to 0.27), 144 K2s,
by at most 0.12 %, and 1,122 periods, by at most 0.08 %. **An error of 0 is an
error too small for the decimals, never an exact value**, and an e of 0 can be
one below 0.00005.

## Provenance

- **Citation**: [Pourbaix 2004](/data/papers/index.md#pourbaix2004).
- **VizieR**: `B/sb9` (`main`, `orbits`, `alias`), over
  `scripts/refresh/pull/tap-pure.ts`'s `VIZIER`: CDS, or the CfA mirror when
  CDS is unreachable. The stamp (`data/stamps/refresh-sb9.json`,
  `answeredBy`) names which answered.
- **Edition**: VizieR's revision of 2024-04-22; its orbits last changed on
  2023-10-02 (the catalogue ReadMe's History).
- **Retrieved**: 2026-12-28.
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
