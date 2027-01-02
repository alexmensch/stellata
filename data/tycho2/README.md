# Tycho-2 — astrometry and BT/VT photometry

Two TSVs from VizieR `I/259`, filtered to the TYCs our designation
sources mention and the rows naming a manifest HIP. Tycho-2 is the first-order source for exactly the rows
Gaia misses: [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) routes the direction, proper
motion and V-magnitude cascades here for TYC-bearing records with no
Gaia solution.

```
tycho2_main.tsv     372,630 rows from I/259/tyc2. Mean position
                    (ra_mdeg/de_mdeg), the observation epochs behind it
                    (ep_ra/ep_de), proper motion + errors, BT/VT + errors,
                    prox, HIP, pflag, and the observed ra_icrs/de_icrs.
                    Which cell a propagation starts from and at which
                    epoch: README.md#which-position-to-propagate-from.
tycho2_suppl1.tsv   5,910 rows from I/259/suppl_1 — Tycho-1 and
                    Hipparcos stars. Observed position only (no mean
                    solution), PM where flag='H', BT/VT + errors, prox,
                    HIP, flag.
```

## Which position to propagate from

Tycho-2 states two positions per star, at two different epochs.

| Cell | What it is | Epoch |
|---|---|---|
| `ra_mdeg` / `de_mdeg` | the mean solution's position — what a propagation starts from | **J2000** |
| `ra_icrs` / `de_icrs` | the observed Tycho-2 position | main: **`1990 + ep_ra_icrs_since_1990`** / **`1990 + ep_de_icrs_since_1990`**, per row and per coordinate; supplement: **J1991.25** |
| `ep_ra` / `ep_de` | mean epoch of the OBSERVATIONS behind the mean solution | — |

**`ep_ra` / `ep_de` are not the mean position's epoch**, and reading them as one
is the trap this table exists to close: they date the observations, the position
they produced is referred to J2000, and advancing from them adds `2000 - ep_ra`
of extra motion to every row. Those epochs run 1957.24–1991.85 in the direction
tier's own cohort and **1913.72–1992.47** across the whole table, so the error
reaches 42.8 yr on a tier row and 86.3 yr at the table's worst. Nothing reads them.

```bash
awk -F'\t' 'NR>1 {for (c=7; c<=8; c++) if ($c!="" && (m==""||$c<m)) m=$c} END {print m, 2000-m}' \
  data/tycho2/tycho2_main.tsv
```

Both epochs are **measured, not assumed** — the same discipline
[Direction resolution](../../scripts/catalog/distance/README.md#direction-resolution) applies to the
SIMBAD tier:

- Over the 3,182 rows with a mean solution, a proper motion above 100 mas/yr and a
  SIMBAD position cited to Gaia DR2 or EDR3 (`simbad_values.tsv`, by TYC,
  2027-01-01), propagating from J2000 lands a median
  **0.070″** from SIMBAD's own J2016 place (p90 0.268″) against **1.564″**
  (p90 3.618″) propagating from `ep_ra`/`ep_de`. Expressed as years of each
  star's own motion, the second reads a median 9.51 yr adrift, and dividing that
  by `2000 - ep_ra` gives **1.014** — the signature of a position that sits at
  J2000.
- The main table prints each observed coordinate's own epoch (`EpRA-1990`,
  `EpDE-1990`): RA 1991.02–1992.11, Dec 1990.72–1992.28, RA mean **1991.70**
  over all rows and over the 1,802 `pflag='X'` rows alike — the 1991.67 the
  X rows solve to against another catalogue's rate. The supplement prints none
  and solves to **1991.25** over its 81 measurable rows, its stated epoch.
- Against HIP2, the per-row epoch is what closes the gap: over the 1,046
  spine pairs whose HIP Gaia cross-matches to no source, carrying HIP2 to it takes the right entry's 99th
  percentile from 0.39″ to 0.18″
  ([The tolerances](/scripts/catalog/membership/positional-witness/README.md#the-tolerances)).

**A `pflag='X'` row is carried from its observed cell's own two epochs**, RA
and Dec each over its own years, by the direction tier and every match alike.

`pm_ra` is μ_α* — the cos δ factor is already applied — so it is added along the
local east tangent directly, never divided by cos δ again.

`ra_icrs` earns its place on the **1,802 `pflag='X'` rows**, which have no mean
solution at all: `ra_mdeg`, `ep_ra`, `pm_ra` and their Dec siblings are all empty
there and the observed cell is the only position the row has. `pflag='P'` (5,555 rows) means the mean solution is
the photocentre of a pair, not one star's place — both entries of
such a pair carry the same mean position, so only their observed cells tell them
apart. `BT` and `VT` are each entry's own: no P pair prints the same two. Every row has an observed cell, and the parse keeps it beside the chosen position
for the [positional witness](/scripts/catalog/membership/positional-witness/README.md#the-two-witnesses).

## The two tables overlap on 254 TYCs

Supplement 1 is documented as Tycho-1 stars absent from the main
catalogue, but 254 of the mentioned TYCs appear in both. **The main table
wins**: it carries a mean epoch and a proper motion, and the supplement's
`flag='T'` rows (1,404 of 5,910) carry no PM at all. Consumers read the
supplement only where the main table has no row.

## The request set — manifest ∪ IV/25

The pull derives the mentioned-TYC set (`tycho2Request`, `scripts/refresh/tycho2/`) from the
membership manifest's `tyc` column (372,177) unioned with IV/25's own TYCs
and the entries its re-keyed HD corrections moved an HD off (336 more than the
manifest already names), for 372,513 requested. The pull also keeps every row
whose `hip` names one of the manifest's 118,218 HIPs, so both entries
Tycho-2 gives a HIP are in the table for the pair rule
([The request set](/scripts/refresh/tycho2/README.md#the-request-set)):
2,608 main and 3,185 supplement rows (every supplement one `flag='H'`) that
no TYC names.

`refresh:simbad-tyc-hd` asks the same TYCs and every Tycho-2 pair's entries:
both pulls build the TYC part through one `tycInputs`
(`scripts/refresh/tycho2/tyc-request.ts`), which parses each side into integer
triples, so they cover the same entries and a differently-spelled cell cannot
drift them apart.

Coverage, re-measured 2027-01-01 against the committed tables:

| Cohort | Requested | Reached |
|---|---|---|
| Manifest TYCs | 372,177 | 372,159 |
| TYCs off IV/25 and its corrections alone | 336 | 334 |
| Union | 372,513 | 372,493 |

The refresh hard-fails on a manifest TYC that reaches neither table **and**
whose pair entry is unreached too. All 371,328 manifest TYCs with `TYC3=1`
reach Tycho-2, so a primary that misses is a membership event for [§ 6](/docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change) to
adjudicate, or an upstream regression — not a refresh landing short. The whole
residual sits in the 849-row component cohort (`TYC3>1`), 831 of which reach,
and Tycho-2 carries the pair's `TYC3=1` entry for all 18 that do not: it lists
as one star a pair IV/25 resolves, so the component's own row never existed to
be pulled.

**That pair entry is evidence of the merge, not a solution the component
inherits.** `scripts/catalog/tycho2-parse.ts` indexes on the full
`TYC1-TYC2-TYC3` and the direction cascade looks the record's own TYC up in
it, so a `TYC3=2` component draws nothing from Tycho-2 whichever verdict this
gate reaches. All 18 have SIMBAD astrometry in
`data/simbad/simbad_values.tsv`, yet one alone ships, 5619-1257-2, placed by its
Gaia 5p solution; the other 17, two with a Gaia source, park for want of a
usable parallax. **This gate measures the pull's reach, never a
record's placement** — an unreached TYC does not imply an unplaced record, and
reading it that way is what the pre-manifest wording got wrong.

One limit to know: `reached` is the filtered pull, so a pair entry is visible
to the gate only when the pull keeps it — the request set names it, or its
`hip` names a manifest HIP. 685 of the 1,020 requested `TYC3>1` components have
no pair primary in the TYC request set (counted over TYCs alone; a primary
carrying a manifest HIP is kept anyway), and an unreached one whose primary
is kept by neither would fail the gate even where Tycho-2 carries the pair. None
is unreached today; widening the request set to cover every component's pair
primary is the fix if one ever is.

The 20-row residual across the whole request set is entirely `TYC3=2` —
secondary components IV/25 names that Tycho-2 does not carry as separate
entries:
`103-2864-2`, `724-2738-2`, `1065-3144-2`, `1454-1134-2`, `1623-800-2`,
`1655-484-2`, `2013-959-2`, `2133-2964-2`, `2156-1015-2`, `2859-2231-2`,
`3224-2276-2`, `4005-261-2`, `4476-387-2`, `4480-1545-2`, `4522-1564-2`,
`5619-1257-2`, `5816-358-2`, `6284-876-2`, `7422-1737-2`, `8991-538-2`.

## Why the pull is range-batched rather than key-filtered

The filter runs locally, over 24 queries that each scan a contiguous TYC1
band, because VizieR can express no server-side filter on the full
identifier. Its ADQL parser rejects `CAST`, and without one its Postgres
backend overflows int32 composing `TYC1*1000000 + TYC2*10 + TYC3` into a
single key. Restricting by TYC1 alone saves nothing either — the manifest
mentions all 9,537 regions. The range scans are cheap (~2 min for the
whole 2,539,913-row main table from CDS, under an hour for both tables from IDIA),
so the pull transfers the table and
keeps 15% of it.

**Every band reply is checkpointed**, as any TypeScript pull's is
([The checkpoint](/scripts/refresh/pull/README.md#the-checkpoint)): about
400 MB of CSV, the unfiltered rows, held until both tables land.

Nothing is written until every gate has passed — each table's fraction
band and pinned rows, then the cross-table manifest cover. A gate failure
leaves the committed TSVs and the pull's record untouched, so a
half-committed failing pull can never read as fresh.

## The pinned row

`TYC 3694-2544-1` (HD 14039) is the main table's spot row on `ra_mdeg`, so every
pull checks its J2000 mean cell. Its printed
AT-HYG cell matches this table's unpropagated mean position to 8 decimal
places, so it lacked the 6.5″ the star moves from J2000 to J2016.

At 408 mas/yr it tells the two epochs of [Which position to propagate
from](#which-position-to-propagate-from) apart: it lands 0.116″ from Gaia's own place on the J2000 epoch
and 3.7″ away on the observation epochs. Gaia's 5p solution places the star in
the catalogue, so its row in `scripts/catalog/validate/sky-position-corpus.tsv`
checks the Gaia tier.

## Provenance

- **Citation**: [Høg 2000](/data/papers/index.md#hog2000) (Tycho-2).
- **VizieR**: `I/259` (`tyc2`, `suppl_1` tables), over
  `scripts/refresh/pull/tap/tap-pure.ts`'s `VIZIER`: CDS, or a mirror of it when
  CDS is unreachable. The stamp (`data/stamps/refresh-tycho2.json`,
  `answeredBy`) names which answered.
- **Retrieved**: 2026-08-25; re-pulled from CfA 2026-11-16 with the rows naming a manifest HIP, and from
  IDIA 2027-01-01 on a moved request, to the same bytes.
- **Licence**: CC BY-NC 3.0 IGO, on its [ReadMe](https://vizier.cfa.harvard.edu/ftp/cats/I/259/ReadMe); credit ESA
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)). Cite
  [Høg 2000](/data/papers/index.md#hog2000).

Tycho-2 is a completed 1997-epoch publication, so upstream will not
republish; a re-pull is warranted only when the request set moves.

## Consumed by

- `scripts/catalog/tycho2-parse.ts` → the direction, PM and V cascades'
  `tycho2` tier, on <!-- count:build-catalog/placement.direction.tycho2.mean -->68<!-- /count --> direction rows placed from the mean solution, <!-- count:build-catalog/placement.direction.tycho2.observed -->8<!-- /count --> from
  the observed cell and <!-- count:build-catalog/placement.direction.tycho2.photocentre -->4<!-- /count --> on a photocentre, and <!-- count:build-catalog/brightness-colour.v.tycho2.inside-bt-vt-range -->187<!-- /count --> + <!-- count:build-catalog/brightness-colour.v.tycho2.outside-bt-vt-range -->6<!-- /count --> V rows, inside and
  outside the BT/VT transform's range. The rest of the no-Gaia astrometry cohort:
  <!-- count:build-catalog/placement.direction.cns5 -->3<!-- /count --> rows route CNS5 on a GJ
  number and <!-- count:build-catalog/placement.direction.simbad -->75<!-- /count --> route SIMBAD, none of them carrying a TYC
  ([§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)).
- `BT − VT`, its errors and `prox` give the colour of a close pair's star where
  Gaia's mixes in its neighbour
  ([Whose colour it is](/scripts/catalog/photometry/gaia-photometry/README.md#whose-colour-it-is)).
- The same parse feeds the **PM rescue cascade**
  (`scripts/catalog/distance/pm-rescue/README.md`) on a further **<!-- count:build-catalog/placement.pm-rescue.tycho2 -->101<!-- /count -->** rows.
  These carry a Gaia position but a 2p solution Gaia fitted no proper motion
  to, and Tycho-2 is the tier admitted without a bibcode check, because a
  1997 publication cannot be Gaia's own reduction returning. A `pflag='P'` row
  is admitted here deliberately: the light centre's motion is the quantity
  wanted, and the flag's warning is about the position.
- The **positional witness**
  (`scripts/catalog/membership/positional-witness/README.md`) reads
  `observed` with its two epochs, on every row it is handed.

Every count above is pinned in `scripts/catalog/build-catalog-expected.json`
(`placement.direction.tycho2.*`, `brightness-colour.v.tycho2.*`, `placement.pm-rescue.tycho2`) and moves with membership —
read it rather than this list when they disagree.

The parser keeps both positions, `mean` (null where the row has no mean
solution) and `observed` with its own two epochs, and the main table's row wins
on the 254 identifiers both tables carry. `tycho2Position`
(`/scripts/catalog/measured-position/source-positions-pure.ts`) is the one place
that picks which stands for the star
([Which position to propagate from](#which-position-to-propagate-from)).

## Refresh

`pnpm run refresh:tycho2` (`scripts/refresh/tycho2/`).
`--force` re-pulls when its record is fresh
([Freshness](/scripts/pipeline/README.md#freshness--one-mechanism)).
