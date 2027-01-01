# The additions — primaries rows no seed founds

The manifest rows the primaries add beyond the [seeded records](../seeding/README.md):
every IV/25 Tycho-2 star, I/239 HIP and CNS5 census row none of those is, grouped into
stars and admitted as manifest rows or ledgered onto the record they resolve
to. `addition-items-pure.ts` enumerates the items and the cells each derives
from; grouping, the binding derivation and admission run in
`admission-pure.ts`, and the ledger's codec is
`../additions-ledger-tsv.ts`. This README is the authority for all of it. The
manifest it feeds: `../README.md`.

## Files in this area

```
scripts/catalog/membership/additions/
  addition-items-pure.ts   The items, one per primary row the spine lacks,
                           and the cells an item or group derives its binding
                           from. Imports nothing from the generator module, so
                           build:astrometry-request enumerates them without
                           reaching the manifest's declaration
                           (../../../util/sources/README.md#reached-means-read).
    (+ test)               Also unit-tested in
                           ../membership-manifest-pure.test.ts, over that
                           suite's primaries fixture.
  admission-pure.ts        admitAdditions: the claim set seeded from the
                           spine side, the grouping, each group's
                           derivation, the admission order and the
                           collision guard; the admitted rows, the
                           components' identity rows and every outcome.
                           Builds manifest records, so it stays apart from
                           addition-items-pure.ts. Tested through
                           ../membership-manifest-pure.test.ts.
```

## Grouping and admission

`findAdditions` (the audit) yields three cohorts the spine lacks: IV/25 Tycho-2
stars by TYC, I/239 HIPs, CNS5 census rows. The same star reaches that list
once per primary, so the cohorts are **grouped** before admission
(`groupAdditions`): an HD item joins the HIP item Tycho-2's own `hip` column
or IV/27A names for it (123 + 5 groups), and items deriving one source are one
star — except two TYC items, which are two Tycho-2 stars whatever the
best-neighbour walk says. Each item derives on its own cells through the
binding derivation, so a SIMBAD object carrying both a HIP and a TYC joins an
I/239 HIP with no HD link to its Tycho-2 star (19 such, plus 4 CNS5 rows),
where the raw walks alone left two records for one star.

**Admission applies the collision guard's rule at the door.** A group takes
only designations **no record already answers to** — cell or alias,
compared on `hd` / `hr` / `hip` / normalised GJ — and only a raw source no
spine record carries. A designation on two records names a granularity and
keys no SID ([§ 4.1](/docs/sid.md#41-same-as-equivalence-graph)), so attaching one another record holds would
cost that record its key for nothing. The claim set is the spine's after the
label merge and **grows as each group is admitted**, so the rule reads the same
whether the record already answering is a spine row or an earlier addition.
The consequences:

| Outcome | Groups | What it is |
|---|---|---|
| `admitted:hd_link_gap` | <!-- count:membership-manifest/membership.admit.hd-link-gap.crosswalk-gated -->52,475<!-- /count --> by cross-walk + <!-- count:membership-manifest/membership.admit.hd-link-gap.simbad-corroborated -->2,180<!-- /count --> by SIMBAD + <!-- count:membership-manifest/membership.admit.hd-link-gap.none -->168<!-- /count --> unbound | IV/25 star, lowest admitted HD < 100,000 — AT-HYG's link defect |
| `admitted:hd_omitted` | <!-- count:membership-manifest/membership.admit.hd-omitted.crosswalk-gated -->2,880<!-- /count --> by cross-walk + <!-- count:membership-manifest/membership.admit.hd-omitted.simbad-corroborated -->1,635<!-- /count --> by SIMBAD + <!-- count:membership-manifest/membership.admit.hd-omitted.none -->562<!-- /count --> unbound | IV/25 star, HD ≥ 100,000 |
| `admitted:hip_omitted` | <!-- count:membership-manifest/membership.admit.hip-omitted.crosswalk-gated -->147<!-- /count --> by cross-walk + <!-- count:membership-manifest/membership.admit.hip-omitted.simbad-corroborated -->145<!-- /count --> by SIMBAD + <!-- count:membership-manifest/membership.admit.hip-omitted.position-named -->4<!-- /count --> by position + <!-- count:membership-manifest/membership.admit.hip-omitted.none -->129<!-- /count --> unbound | I/239 HIP with no IV/25 star |
| `admitted:cns5_census` | <!-- count:membership-manifest/membership.admit.cns5-census.crosswalk-gated -->2,842<!-- /count --> by cross-walk + <!-- count:membership-manifest/membership.admit.cns5-census.none -->515<!-- /count --> unbound | a CNS5 row whose GJ no seeded record holds: the `GJ 1xxxx` numbers, and a system's other stars under a number the [V/70A cohort](#a-number-the-v70a-cohort-seeds-is-not-held) seeds |
| `component:<anchor>` | <!-- count:membership-manifest/membership.component -->351<!-- /count --> | every designation it arrived with is another record's. Of the 465 on 2026-09-29, 460 were the second Tycho-2 entry of a resolved pair whose HD (and, through Tycho-2's `hip`, HIP) a spine record carries, and 5 the second of a pair neither component of which is on the spine. Not a row; ledgered onto the record it resolves to. Five left the class when the curated HD corrections freed the number their anchor was wrongly displaying ([Curated overrides](../../classic-ids/label-merge/README.md#curated-overrides-and-what-does-not-belong-in-them)) |
| source left empty, on a spine record | <!-- count:membership-manifest/membership.addition-binding.on-spine -->43<!-- /count --> | Gaia fitted one source where Tycho-2 resolved two stars |
| source left empty, gate refused | <!-- count:membership-manifest/membership.addition-binding.refused -->146<!-- /count --> | the derivation reached candidates and both gates refused every one |

The audit's headline cohort sizes (60,344 / 566 / 3,362) are pre-grouping and
pre-admission; the table above is what the manifest carries.

**Those 5 are two groups arriving with one designation and no spine record to
lose it to.** IV/25 resolves HD 23068, 37703, 45900, 63846 and 86269 onto two
Tycho-2 stars each — close doubles at 1.5–3″, HD 45900's pair at 8.5″, flagged
`n_tyc > 1` — and neither component is on the spine. Admission is sequential,
so its order fixes which one takes the designation: the group whose bound
source publishes a Gaia parallax first, then one bound to a source with none,
then an unbound one — the designation goes to the record that ships, since the
others park for want of a parallax — then TYC, HIP, GJ. A total order over
content, never over walk order. HD 86269 is why the parallax is read rather
than inferred from the binding: both entries bind, and SIMBAD's A (the lower
TYC) sits on a 2-parameter source, so the number goes to B and ships.

The guard is keyed on the **normalised GJ, letter included**: `GJ 3131B` is the
other component of `GJ 3131A`'s pair, a second star under a second designation,
and matching the bare number as well ledgers 21 CNS5 component stars away as
components of their own primaries. Whether the system is represented at all is
the cohort filter's question, and `spineKeys` answers it against the bare
number there.

### A number the V/70A cohort seeds is not held

`heldKeys` counts the records of places alone. A number the
[V/70A cohort](../seeding/README.md#the-v70a-cohort) seeds leaves CNS5's rows for
it enumerated, less the ones the cohort answers for (`coveredCns5`).

### A number only CNS5 issues is not held

The cohort filter matches a GJ on its bare number, so a record holding
`GJ 9681A` would mark the whole system held and CNS5's `GJ 9681B` would never be
enumerated. `heldKeys` therefore leaves out a record's GJ that V/70A does not
print: CNS5's row for it is enumerated and grouped back onto that record as a
component, and the system's other CNS5 stars are admitted. Seven stars rest on it
(GJ 871.1B, 2060C, 2123C, 9118B, 9316C, 9476B, 9681B).

<!-- count:membership-manifest/membership.addition.blocked-designation -->2<!-- /count --> admitted rows ship without a designation their primaries publish
(`addition.blocked-designation`): TYC 8188-4142-1 on HIP 50798 without
HD 90034, TYC 8374-2988-1 on HIP 93538 without HD 176555, each held by a spine record. The record ships; only the label is withheld.

No admitted row keys on a Gaia id alone — admission throws on one, since a
group with no classical designation left is ledgered as a component — and no
designation one carries sits on a second row (`sharedDesignations`, <!-- count:membership-manifest/sharedDesignations -->67<!-- /count -->, every
one a spine-side `hd:` or `hr:` pair), so SID allocation mints every addition under `hd:` /
`hip:` / `gl:`. The two answer only together: the first says the row has a classical
designation, the second that the designation is its own.

<a id="admission-is-not-a-promise-of-a-record"></a>**Admission is not a promise of a record.** An admitted row walks the [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)
cascades like any other, so one that reaches no owned parallax or no V parks on
`data/membership/parked-ledger.tsv` under the existing reason codes
([Per-row pipeline](../../parse/README.md#per-row-pipeline)). Manifest rows are the membership
term; the record count is that term less the parks.

An addition's other labels come by **designation-keyed** joins over the same
primaries — HR from V/50 by HD, HIP from IV/27A by HD or Tycho-2's own
column, the Flamsteed number by [the one rule](../../flamsteed/README.md#the-rule) — never through the source-keyed overlay.

**An addition binds through the spine's own derivation** — the same four
sources, consensus ranking and both gates
([The four sources, in precedence order](../binding/README.md#the-four-sources-in-precedence-order)),
on the group's TYC, HIP and CNS5 GJ. One derivation for every primaries row is
what keeps the magnitude term from drawing a named star twice: the union
dedupes on bound source_ids only ([The union dedupes on the derived binding](../magnitude-term/README.md#the-union-dedupes-on-the-derived-binding)),
so a source an addition could bind but does not comes back as a second,
unnamed record. SIMBAD is the route that matters here — its object under the
row's own TYC names the source where Tycho-2's best-neighbour walk reaches
nothing — and an I/239 HIP no route reaches takes its floor source by position
([The position witness](../binding/README.md#the-position-witness)). A winner a spine record already holds, or that two groups reach,
leaves the cell empty, as a spine collision does. The `admit.magnitude.*` codes
count the magnitude rows that are still some primaries row's unshipped
candidate, by why it was not shipped. Each such row's lineage code is
`admit.magnitude.<reason>`, citing the proposing row's origin, and
`MEMBERSHIP_INVARIANTS` fails the build on any `admit.magnitude.withheld` row
([Invariants](../../lineage/invariants/README.md)). A derived source a
`pair_component` disposition declines counts as `component`, since the review
names it the other star of the pair (44 Boo A's derivation reaching i Boo B);
any other disposition that declines it leaves it `withheld`, which fails.
`runner_up` and `component`
are allowed because most of their rows are a resolved pair's second star; the
defects inside them — a star drawn twice, a designation on the wrong
component, an unrelated star ledgered as a component, a pair's light counted
twice — each carry their own fix and check.
