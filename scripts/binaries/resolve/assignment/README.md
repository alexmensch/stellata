# The star-to-letter assignment

Which letter of a WDS system each HIP and each Gaia source is, decided once
from the catalogues and never from what a route bound. Every Stage 2 route
and propagation binds a star through it (`../README.md#the-order-of-the-passes`):
a route proposes `(component, star)`, the assignment admits it as the
component's own, as a marked copy of its primary's star, or refuses it.

## Files in this area

```
scripts/binaries/resolve/assignment/
  star-assignment-pure.ts    buildStarAssignment: hipOwner, sourceOwner and
    (+ test)                 admit over one run's pair rows, ORB6, Hipparcos
                             reference components, HIP2, Gaia astrometry and
                             SIMBAD's WDS cross-IDs; holdsAsOwn; the
                             tolerances; OWNER_RANKS.
```

## Where a letter sits

Per system, letters are placed by measurement first: the most canonical
pair primary at its row's WDS precise coordinate (J2000), then each other
row's primary at that row's own coordinate, unless it lies within 2″ of a
letter already placed outside its line (Rigel's BC row repeats A's
coordinate). Every other letter is placed from the nearest placed one along
the pair rows' last measured (ρ, θ), breadth first, neighbours in
anchor-rank order: a wide pair's 1° θ alone is 3″ at 184″ (07097+6045 AB),
so a chain never outranks a measured coordinate. A letter's primary
sub-letter (`A` → `Aa` → `Aa1`) sits on it. Letters a row joins at ρ ≤ 2″
(`STAR_POSITION_TOLERANCE_ARCSEC`), or at ρ = 0 or unmeasured, are one star
to Gaia: a **blend group**, whose most canonical letter is its primary.

A star's position (a Gaia source's, or a HIP's HIP2 position, both carried
to J2000) **decides** a letter when it lies within 2″ of it and at most half
the distance of the nearest letter outside its primary line
(`STAR_POSITION_RUNNERUP_FACTOR`). Not decisive, with every letter in reach
in one blend group: the group's primary.

### Two stars on one letter

A row's precise coordinate sits on the secondary, or between the two stars,
in some resolved pairs (ε Boo, μ CMa, β Lep), and one letter would then own
both. Where a row joins two letters at ρ > 2″ and the system's SIMBAD-listed
sources leave one of them holding several stars and the other none, the one
pair of those stars whose own offset, at Gaia's epoch, runs along the row's
(ρ, θ) seats both letters: the primary at the star the offset starts from,
the secondary at the other. SIMBAD only lists which sources to look at; its
letters never decide a seat, and nor does brightness. The rest of the system
is then placed again from the seats, which outrank any row's coordinate.

## Who owns a HIP

[§ 9's order of witnesses](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it),
with a Hipparcos letter translated to WDS's by measurement wherever one speaks:

| Rank | Owner |
| --- | --- |
| `hipparcos_reference` | Hipparcos's reference component (`m_HIP`'s first letter, CCDM lettering) where its position — Gaia's cross-match within 0.1″, else HIP2 — decides that letter |
| `position` | the letter the position decides when it is not the reference letter's line, or the decided letter of a single-star entry |
| `hipparcos_geometry` | position silent: the WDS pair whose offset at J1991.25 — its best visual ORB6 orbit, else WDS's first and last measures interpolated — matches Hipparcos's own ρ / θ (within max(0.15″, 30 %) and 20°) names the reference letter, its primary when straight and its secondary when reversed |
| `hipparcos_letter` | neither speaks: the CCDM letter as printed, `confirmed: false`, so the identifier rule can count it |
| `blend_primary` | a single-star entry over one blend group: the group's primary ([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it) rule 4) |
| `simbad` | SIMBAD's per-letter HIP, only when it names one primary line |

Nothing speaks: **undecided**, and a route's binding stands.

## Who owns a Gaia source

Its position decides (`position`), else its blend group's primary
(`blend_primary`), else SIMBAD's letter for it on one primary line
(`simbad`), else undecided.

## What a route may bind

`admit` checks the proposal's source and HIP each:

- the owner's line holds it — the same letter, its primary line, or a
  compound naming it (`holdsAsOwn`) — or no one owns it: **own**;
- the component sits in the owner's blend group: a **blend copy**, the
  owner's star carried as inherited from it, never the component's own;
- otherwise **refused**, citing the owner and the rank that decided it.

A refused identifier refuses the whole proposal: a source and its HIP move
together.
