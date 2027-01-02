# Gaia DR3 parallax calibration

Two published corrections to a Gaia DR3 parallax and its error, each a pure
function whose validity range is a state of its result, never a zero
correction. `build:binaries` ([Stage 1](/scripts/binaries/load/README.md))
and `build:catalog` ([The direction tier's two Gaia files](/scripts/catalog/parse/README.md#the-direction-tiers-two-gaia-files))
each load their Gaia rows calibrated
([One calibrated Gaia map](/scripts/catalog/membership/magnitude-term/README.md#one-calibrated-gaia-map)), so every
reader downstream sees the calibrated pair; a reader of a parallax takes
`CalibratedGaiaRow`, so a published row cannot reach one.

## Files

| File | Owns |
|---|---|
| `zero-point-pure.ts` | `lindegrenZeroPoint`: the parallax bias Z5 / Z6 of [Lindegren 2021](/data/papers/index.md#lindegren2021), Tables 9 and 10, eq. (A.1), and its range |
| `error-inflation-pure.ts` | `elBadryInflation`: the error factor f(G) of [El-Badry 2021](/data/papers/index.md#elbadry2021), eq. 16, its range, and `elBadryFitSample`, whether a source meets the fit's sample cuts |
| `calibrated-row-pure.ts` | `calibrateGaiaRow`: a published `GaiaAstrometryRow` with both applied, the published pair kept on `parallaxCalibration` (its parameter type, `PublishedGaiaRow`, refuses a row already calibrated); `calibrateGaiaRows`, a keyed table of them; `onCommonFooting`: two rows' parallaxes made comparable, and `comparedParallaxes`, the same for sides that may be another catalogue's ([Comparing two rows](#comparing-two-rows)) |

## The zero-point

Z is read in µas from the source's G magnitude, the colour its fit used and
its ecliptic latitude β, and the corrected parallax is published − Z. The
colour depends on the fit: a 5-parameter solution's `nu_eff_used_in_astrometry`
(Table 9), a 6-parameter solution's `pseudocolour` (Table 10). The parser
reads the two as one union ([gaia-astrometry-source](../../sources/README.md)),
so a fit without its colour cannot reach here; a 2-parameter row has no
parallax to correct.

The validity range follows the authors' implementation (`zpt.py`, held as the
entry's second copy), not the paper's figures: 6 < G < 21, νeff 1.1–1.9,
pseudocolour 1.24–1.72, every bound open. Outside it the parallax stays as
published, with `not-applied` and its reason.

## The error inflation

f(G) is El-Badry's fit to the excess scatter of wide-binary parallax
differences, valid 7 < G < 21. Outside it, G 6–7 included where the zero-point
does apply, the error stays as published.

**The factor is floored at 1**, a departure from eq. 16, whose fit dips below
1 past G ≈ 18.6 (0.95 at G 21). The dip is measured on its cleanest sample,
and the paper reads every factor as a lower limit (Sect. 5.5); shrinking a
published error would claim more precision than Gaia states.

The fit's sample is pairs wider than 5″ with RUWE < 1.4 for both components
(Sect. 5.4). A source outside it, RUWE ≥ 1.4 or a WDS companion at ≤ 5″, still
gets f(G), and its lineage marks the factor a lower limit
([Astrometry lineage](/scripts/binaries/astrometry/README.md#astrometry-lineage)).
The RUWE threshold is `GAIA_RUWE_UNRELIABLE_THRESHOLD` from
`../gaia-distrust.ts`.

## Comparing two rows

**A comparison of two Gaia parallaxes keeps a step only where both rows took
it** (`onCommonFooting`): the zero-point where both are in its range, the
inflation where both are, otherwise each side's published value. For the
zero-point this is forced: a row outside its range still carries Gaia's bias,
just unmodelled, so correcting one side alone opens a gap neither measurement
shows — γ¹ For B alone taking −0.023 mas moved the pair's parallax gap from
2.56σ to 3.10σ. The inflation cannot open a gap, since one side's larger error
only widens the combined one; it is matched by decision, so that every
quantity in a comparison stands on one footing, and a side the inflation
reaches alone compares on its published, stricter error. Binaries Stage 5
([Comparing two Gaia rows](/scripts/binaries/optical/README.md#comparing-two-gaia-rows))
and the placement of each system
([One distance](/scripts/binaries/placement/README.md#one-distance))
compare every pair of Gaia rows this way; a single row's distance keeps both
steps.
