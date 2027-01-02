# The star-to-letter assignment

Which letter of a WDS system each HIP and each Gaia source is, decided once
from the catalogues and never from what a route bound. Every Stage 2 route
and propagation binds a star through it (`../README.md#the-order-of-the-passes`):
a route proposes `(component, star)`, the assignment admits it as the
component's own, as a marked copy of its primary's star, or refuses it.

## Files in this area

```
scripts/binaries/resolve/assignment/
  letters-pure.ts             holdsAsOwn, primaryLine: which tokens name one
                              star.
  system-geometry-pure.ts     systemGeometry (where each letter sits, and the
                              blend groups per survey), seatMeasuredPairs,
                              positionVerdict, offsetSense.
  hipparcos-reference-pure.ts referenceByGeometry: the WDS letter
                              Hipparcos's own ρ / θ name.
  visual-orbit-pure.ts        visualOrbit, a pair's published orbit as an
                              offset at any year, and confirmedOrbitOffset,
                              the one its last measure bears out.
  star-assignment-pure.ts     buildStarAssignment: hipOwner, sourceOwner,
    (+ test)                  starOf and admit over one run's pair rows,
                              ORB6, Hipparcos reference components, HIP2,
                              Gaia astrometry and SIMBAD's WDS cross-IDs;
                              OWNER_RANKS. Its test covers the folder.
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
sub-letter (`A` → `Aa` → `Aa1`) sits on it. A compound (`AB` in `AB,C`) stands at its
primary's letter, its row read after every row naming that letter alone. Letters a row joins at ρ ≤ 2″
(`POSITION_TOLERANCE_ARCSEC`), or with neither ρ nor θ, are a **blend
group**, whose most canonical letter is its primary, unless Gaia splits them
([below](#where-gaia-splits-a-pair)). A row with a θ and no ρ is WDS's
overflow, wider than 999.9″, and never blends.

A star's position (a Gaia source's, or a HIP's HIP2 position, both carried
to J2000) **decides** a letter when it lies within 2″ of it and at most half
the distance of the nearest letter outside its primary line
(`POSITION_RUNNERUP_FACTOR`, the membership build's own). Not decisive, with every letter in reach
in one blend group: the group's primary.

### Where Gaia splits a pair

Two measured stars whose own offset, at Gaia's epoch, runs along a row's last
(ρ, θ) — within max(0.15″, 30 %) and 20° — **seat** the row's two letters:
the primary at the star the offset starts from, the secondary at the other.
Only a unique such pair seats. The system is then placed again from the seats,
which outrank any row's coordinate. A row is tried when:

- ρ ≤ 2″: over every Gaia source within 2″ of either letter. Seated, the two
  no longer blend for Gaia; Hipparcos, which did not split them, keeps its own
  blend groups, so its entry stays the primary's.
- ρ > 2″: only where one letter would own several stars and the other none.
  A WDS precise coordinate sits on the secondary, or between the stars, in
  some resolved pairs (ε Boo, μ CMa, β Lep).

A ρ ≤ 2″ row whose last measure no two stars run along is tried once more, on
its best visual ORB6 orbit at Gaia's epoch: Gl 65 turned from 2.3″ at 10° in
2016 to 0.5″ at 208° in 2024, and Wolf 424 half a turn. The orbit speaks only
where it reproduces that last measure at some time in its year, since a
published orbit is often drawn from the other star, 180° out; and only where no
HIP and no SIMBAD letter already identifies either star. The second star is
looked for at the orbit's offset from the first, which can lie past the 2″.

A compound (`AB` in `AB,C`) seats as its primary's letter while its letters
are one star. SIMBAD's letters and brightness never decide a seat: the WDS
magnitudes' order contradicts Gaia's no more often in close pairs than in wide
ones, so a contradiction is not evidence of a θ flipped by 180°.

`starOf` hands a letter its star before any route runs: the one it is seated
on, else the one SIMBAD-listed source it owns.

A blend group two or more stars still sit on is **crowded**: no measurement
tells its letters apart.

## Who owns a HIP

[§ 9's order of witnesses](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it),
with a Hipparcos letter translated to WDS's by measurement wherever one speaks:

| Rank | Owner |
| --- | --- |
| `hipparcos_reference` | Hipparcos's reference component (`m_HIP`'s first letter, CCDM lettering) where its position — Gaia's cross-match within 0.1″, else HIP2 — decides that letter |
| `position` | the letter the position decides, or the primary of the blend group it sits on, when it is not the reference letter's; the decided letter of a single-star entry |
| `hipparcos_geometry` | position silent: the WDS pair whose offset at J1991.25 — its best visual ORB6 orbit, else WDS's first and last measures interpolated — matches Hipparcos's own ρ / θ (within max(0.15″, 30 %) and 20°) names the reference letter, its primary when straight and its secondary when reversed |
| `hipparcos_letter` | neither speaks: the CCDM letter as printed, `confirmed: false`, so the identifier rule can count it |
| `simbad` | on a blend group two of the system's entries sit on, which Hipparcos therefore told apart: SIMBAD's per-letter HIP |
| `blend_primary` | a single-star entry over one blend group, or nearest a member of it: the group's primary ([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it) rule 4) |
| `simbad` | SIMBAD's per-letter HIP, only when it names one primary line |

Nothing speaks: **undecided**, and a route's binding stands.

## Who owns a Gaia source

| Its position | Owner |
| --- | --- |
| decides a letter that shares its star with no other | that letter (`position`) |
| sits on a blend group with one star | the member SIMBAD names (`simbad`), else the group's primary (`blend_primary`) |
| sits on a crowded group, or on no letter | SIMBAD's letter on one primary line (`simbad`), else undecided |

A compound SIMBAD lists (γ And `BC`) reads as its primary's letter.

## What a route may bind

`admit` checks the proposal's source and HIP each:

- the owner's line holds it — the same letter or its primary line
  (`holdsAsOwn`), a compound read as its primary's letter (`primaryLetter`) —
  or no one owns it: **own**, but on an uncrowded blend group only for the
  group's primary, every other letter taking a copy;
- the component sits in the owner's blend group, one Gaia star over both or,
  on a crowded group, the owner on its own branch and no star of its own line
  known: a **blend copy**, the owner's star carried as inherited
  from it, never the component's own;
- otherwise **refused**, citing the owner and the rank that decided it.

A foreign source refuses the whole proposal: a source and its HIP move
together. Where the source is the component's own, a HIP another letter owns
binds beside it only while one Gaia star stands for both letters (one blend
group, not crowded); otherwise the HIP alone is refused.
