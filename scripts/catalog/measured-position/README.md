# Measured positions

Where each catalogue measured a star, when, and what carries that place to
another epoch. Every position the catalogue and binaries builds match, place
or compare goes through here, so a place nothing can carry is never read as a
carried one.

## Files in this area

```
scripts/catalog/measured-position/
  measured-position-pure.ts    MeasuredPosition (place, epoch per coordinate,
    (+ test)                   motion with its errors), positionAt and its
                               two answers, heldWhereMeasured, MovingPosition
                               (one with a motion, which carriedTo takes
                               outright), and comparisonEpoch /
                               separationArcsec for two of them.
  source-positions-pure.ts     Each source's row as a MeasuredPosition, and
                               the epoch constants: the one statement of when
                               each source measured. tycho2Position picks
                               which of a Tycho-2 row's two positions stands
                               for its star.
  measured-position-fixture.ts Test-only: stillAt and movingAt.
```

## Asking for a position at an epoch

`positionAt` answers `carried`, with the direction and the error the carry
adds (the motion's standard error over the years); `own-epoch`, for a position
with no motion asked for at the epoch it was measured at; or `no-motion`, with
the place under the name `measuredDirection`. A caller cannot read a direction
without matching on which it got, or taking it through `heldWhereMeasured`,
which says which in `Placed.by`. `addedErrorArcsec` is null
where the source states no motion error (CNS5, SIMBAD and V/70A, as parsed).

The primitive underneath, astro-core's `directionAtEpoch`, takes a motion with
both components, so no call to it can pass a missing one.

## A star with no motion

Three rules decide a star whose own source states no motion, in this order:

| Rule | Where | What it does |
|---|---|---|
| **Borrowed** | `resolveProperMotion` (`../distance/space-motion.ts`) | The star is carried on the first motion another catalogue states for it, the one it ships with ([One motion per star](../distance/README.md#one-motion-per-star)). |
| **Held** | `heldWhereMeasured` | No catalogue states one: the place is used where it was measured. Recorded: `resolve.position.held-where-measured` per component Stage 2 bound on such a source, `position_nopm` where the match itself did, `placement.pm-rescue.none.*` per catalogue record. |
| **Every motion agrees** | `placedSources` (`../membership/positional-witness/`) | Which Gaia source a HIP names, only: a motionless source is named where every motion measured for the star names it ([A source with no motion](../membership/positional-witness/README.md#a-source-with-no-motion)). |

Borrowing is measured on stars whose Gaia motion was hidden (2026-12-29, Gaia's
own place at J2000 as the truth): on Hipparcos's motion the median miss falls
from 0.37″ standing still to 0.02″ (115,844 stars), on Tycho-2's from 0.17″ to
0.04″ (248,561). Holding is the lesser error where nothing is stated: of those
Tycho-2 stars, 0.9% moved past the binaries' 2″ match in the 16 years, while
leaving motionless stars out of the match took the Gaia source off components
that SIMBAD's own letters confirm.

## The epoch two positions meet at

`comparisonEpoch` is where the two carried errors combined are smallest: the
mean of the two epochs, each weighted by the square of its motion's error, so
the better-known motion does the travelling. A motion with no stated error, or
none at all, holds its position at its own epoch. One fixed epoch would be
wrong for every pair but a few: Hipparcos's motion is the weaker of the two
over most of the sky, and on a close double it carries the companion, while a
poorly fitted Gaia source's can be weaker still (551 of the 118,407 HIP–source
neighbours).

## The epoch each source states

| Source | Epoch |
|---|---|
| Gaia DR3 | the row's `ref_epoch`, J2016.0 throughout |
| Hipparcos-2 | J1991.25 |
| Tycho-2, mean solution | J2000 |
| Tycho-2, observed cell | the row's own, RA and Dec apart; J1991.25 on the supplement ([Which position to propagate from](/data/tycho2/README.md#which-position-to-propagate-from)) |
| CNS5 | the row's `pos_epoch` |
| SIMBAD | J2000 (`SIMBAD_REF_EPOCH`). SIMBAD prints no epoch: measured over the rows citing Gaia. A row citing 2MASS was observed on 2MASS's own date (stellata-uadc.69.30) |
| V/70A | B1950, in its own equinox (`../gliese-astrometry-pure.ts`) |
| AT-HYG | J1991.25 (`/scripts/binaries/sky-geometry-pure.ts`) |
