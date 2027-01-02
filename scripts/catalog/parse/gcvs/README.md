# GCVS variability cross-match

Parsing `data/gcvs/` and cross-matching it onto catalog records: which
stars are named as variables, and which of those carry a period the
renderer can pulsate. `readGcvsIndex` is the one way to a star's entry;
`../read-stars-inputs.ts` loads it before the walk, the binaries' Stage 1
reads it for the same stars' light, and
`../../stages/sorted-stage.ts` attaches the names and periods from the same
index. The row walk that owns everything else about a record is `../README.md`.

## Files in this area

```
scripts/catalog/parse/gcvs/
  gcvs-source.ts           GCVS and GCVS_CROSSID, the two frozen files
  gcvs-crossid-source.ts   declared (../../../util/sources/), apart because
                           the errata register reads the second alone.
  gcvs-parse.ts (+ test)   parseGcvsMain / parseGcvsCrossref (the two
                           frozen-file readers) with their cell parsers,
                           classifyGcvsVarType, isPlanetaryTransitOnly,
                           isDustDimmed and onlyErupts,
                           bridgeGcvsByGaia, and
                           applyVariability — the post-sort walk that
                           attaches names and pulsation, returning
                           GcvsCounts, the snapshot's gcvs count block
                           (gcvsSummary is its log line).
  gcvs-index.ts            gcvsIndex, the one match of a star to its entry
                           (Gaia source, then HIP, then HD; refused where
                           GCVS puts the variable elsewhere), and
                           readGcvsIndex, which builds it from both files.
                           GcvsIndex.light / gcvsLights: what the V, B−V and
                           distance cascades read of a star, for one star or
                           for a whole manifest.
  gcvs-position-check.test.ts  The furthest star the position check accepts and
                           the nearest it refuses, over the manifest.
  gcvs-light-pure.ts       GcvsLight, what those cascades read, its published
                           values (publishedOf), and gcvsLightAt, the
                           binaries' read of it by a component's identifiers.
  dust-dimmed-source.ts    DustDimmed, what GCVS and the literature say of
                           one of those stars; DUST_DIMMED_PUBLISHED, their
                           published values declared, with their parse.
```

`parseGcvsMain` + `parseGcvsCrossref` read two files from `data/`:

- `gcvs5.txt` — pipe-delimited fixed-width; we pull the GCVS designation,
  period (days), magnitude amplitude (from max-mag / min-mag-I), the
  maximum where the row's band is V (a `p` or `B` maximum is no V), and the
  epoch (`M0`, as the Julian Date `gcvsEpochJd`, null where the cell is blank;
  [Pulsation anchors](../pulsation-anchor/README.md) reads it), and the
  position with its own epoch (`parseGcvsPlace`).
  A row without a parseable period, with zero amplitude, or of a star that
  [only erupts](#outbursting-stars) keeps its entry and states no variability
  (constant stars, supernovae, novae, irregular variables).
- `crossid.txt` — maps foreign-catalogue IDs (`Hip nnnn`, `HD nnnn`, …)
  to GCVS designations. Only `Hip` and `HD` are extracted, the two the
  join keys on.

## The position check

A star an identifier gives a variable's name is that variable only if it
stands where GCVS puts it: within 30″ where a HIP named it, directly or through
its Gaia source, and within 12.4″ where its HD did (`GCVS_MATCH_MAX_ARCSEC`).
Further off it takes nothing from the entry, name, period and V alike. The star
is placed by the catalogue's own [direction cascade](../../distance/README.md#direction-resolution),
carried to the epoch GCVS's position states. Where either side states no
position the identifier stands.

The HD is the weak link: no record states it itself. GCVS gives the variable an
HD number, IV/25 pairs that number with a Tycho-2 entry, and where the two mean
different stars the entry's star takes the name. Most such variables are Miras,
often too faint for Tycho-2 on the night it looked. Over the manifest's rows
(`gcvs-position-check.test.ts`) the check refuses 73 stars named by HD and two by HIP:

| Named by | Furthest accepted | Nearest refused |
|---|---|---|
| HD | ξ UMa B, 11.7″ | V807 Cen, 13.1″ (GCVS's own GSC number is another star's) |
| HIP or its Gaia source | GS Leo, 13.9″ | V1165 Aql, 51.2″ |

SIMBAD, asked on 2027-01-02 for all 73 HD numbers, puts 63 on GCVS's variable and
10 on IV/25's star. Each number whose wrong source that shows is in the
[errata register](/data/errata/README.md); a variable GCVS gives two HD numbers is not.

Shipped records it refuses, the parked rows aside: <!-- count:build-catalog/gcvsRefusedByPlace -->74<!-- /count -->.

## What a matched star takes

`applyVariability` then walks the post-sort catalog and for each star
resolves a GCVS name (`GcvsIndex.match`), then
looks up the period+amp. Two independent gates:

- **Naming** (search) — the resolved designation is attached as
  `gcvsName` whenever a name resolves (~<!-- count:build-catalog/gcvsNamed k3 -->15.2k<!-- /count --> stars, `gcvsNamed`). This
  is the `search-index.json` `g` field. The designation's trailing
  abbreviation also **supplies** `desigCon`, but only where IV/27A's
  Bayer/Flamsteed cross index and SIMBAD's Flamsteed constellation left it empty
  ([Positional constellation membership](../constellations/README.md#positional-constellation-membership));
  only a record that also carries a Bayer, Flamsteed or Gould designation
  renders against it (`naming.dc.gcvs`, <!-- count:build-catalog/naming.dc.gcvs -->0<!-- /count -->). On the 8 records where
  the two disagree the star carries both kinds of designation in different
  constellations and IV/27A wins — a GCVS label reads its constellation out of
  the designation string itself and loses only its expanded alias, while a
  Bayer/Flamsteed label is COMPOSED from this field
  ([The designation constellation](../../classic-ids/designation-constellation/README.md#the-designation-constellation)).
- **Rendering** (pulsation) — period / amplitude / varType apply only
  when the GCVS entry states variability
  (~<!-- count:build-catalog/gcvsMatched k2 -->4.5k<!-- /count -->, `gcvsMatched`). Aperiodic variables — flare stars
  (Proxima = V0645 Cen), RCB (R CrB), irregular (T Tau) — and novae and dwarf
  novae (V1500 Cyg, SS Cyg) are named for search but never pulsate.

<a id="the-level-a-star-swings-about"></a>**A pulsating star's V comes from the same row as its amplitude.** The viewer
swings a star half its amplitude either side of its shipped V, so the two must
come from one source or its peak lands where nobody saw it. `variabilityOf`
forms both from one pair of cells: `amplitudeMag`, and `vRange`, the two
magnitudes it spans. `GcvsIndex.light` hands the range to the V cascade for every class the viewer
pulses ([Pulsating stars](../../photometry/README.md#pulsating-stars)), the
record carries it, and the amplitude it ships is that range's, since promotion
may take a companion's light out of both ends
([A pulsating anchor](../../companions/post-passes/README.md#a-pulsating-anchor)).
`vRange` is null where the row states an amplitude alone (a bracketed minimum)
or its magnitudes in another band. A minimum GCVS gives as a limit (`< 12.4`)
counts as the minimum, as it does in the amplitude: the peak is then exact and
the star may really fade further.

Most catalog stars aren't variable, but the ones that are tend to be the
astronomically interesting ones (Betelgeuse, Mira, Algol, Cepheids, etc.).

Each row's `varType` comes from `classifyGcvsVarType` (`gcvs-parse.ts`):
GCVS EA/EB/EW/E → `VAR_TYPE_ECLIPSING`; ELL with none of those →
`VAR_TYPE_ELLIPSOIDAL` (a close pair whose stretched shapes change the
light as they turn, with no eclipse); the pulsator families →
`VAR_TYPE_PULSATING` or the family's own code; everything else →
`VAR_TYPE_OTHER`. GCVS's uncertainty mark (`SR:`) does not change the
class. `LPB`, a blue long-period pulsating B star, is matched ahead of the
red `L` types and takes SPB's class.

**Where a type names more than one of a pulsator, a spotted rotator and a close
pair, its one period is the first one's.** Measured on the shipped stars (2027-01-01): where the pair is
listed first (`EA+DSCTC`, 23 stars) the period fits an orbit; where the
pulsator is (`BCEP+E:`, 6 stars) it is a pulsation, 0.21 d for Shaula against
orbits of 5.95 and 1,053 d. A spotted rotator listed first is the same case:
V1379 Aql (`RS+E`) carries 26.2342 d, its giant's rotation, against an orbit
of about 20.7 d. Likewise over a pulsator: AI Com (`ACV+DSCT:`, 5.0633 d) and
TZ CrB (`RS+DSCT:`, 1.139789 d) carry periods far longer than a delta Scuti
star's hours. So a pulsator or spotted rotator listed first decides the
class, and otherwise a close pair anywhere in the type does. `pairComponent`
(`hasPairComponent`) records separately that the type names a close pair, so
those stars keep their wings. It is read off every named entry,
with a period or not: alf Tri (`ELL`, no period) has wings and no variability
line.

<a id="dust-dimmed-stars"></a>**A dust-dimmed star is one whose own dust hides
or dims it** (`isDustDimmed`): every `RCB` and `RCB:` type, and FG Sge by name,
because GCVS gives it type `*`, a class of its own. R Coronae Borealis stars
throw off carbon dust that hides them for months or years, so a faint reading
measures the dust, and so does a red one. FG Sge was steady for ten years
([Gehrz 2005](/data/papers/index.md#gehrz2005)), then began to throw off dust in
1992 ([Arkhipova 2022](/data/papers/index.md#arkhipova2022)), and its light
curve is like theirs ([Ohnaka 2022](/data/papers/index.md#ohnaka2022)). The test decides V
and B−V ([Dust-dimmed stars](../../photometry/README.md#dust-dimmed-stars)),
the distance
([Layer 1](../../distance/refinement/README.md#layer-1--bailer-jones-dr3-override)),
and the temperature the star is drawn and sized with
([The radius chain](/src/catalog-format/spectral/README.md#the-radius-chain)).
Where a paper measured the star between fades, its published value comes first
([Dust-dimmed stars — published values](/data/dust-dimmed/README.md)): the V
it holds, its temperature, and R CrB's distance.
None of the class states a period, so none pulsates and no fade is drawn.
Dust-dimmed records on main at 2027-01-02: 15 `RCB` / `RCB:` and FG Sge.

<a id="outbursting-stars"></a>**A nova or dwarf nova is drawn steady** (`onlyErupts`). It sits faint and erupts,
so a smooth swing between its two magnitudes would be wrong nearly all the
time. The rule is a type naming a nova (`N`, `NA`, `NAB`, `NB`, `NC`, `NR`) or dwarf nova
(`UG`, `UGSS`, `UGSU`, `UGZ`) first, since the period is the first kind's, and no close
pair. It keeps its name, states no variability, and its V is the ordinary
cascade's. Its entry says why (`steady: 'erupts'`), so that no other catalogue's period
sets it pulsing (`heldSteady`). Two shipped stars with a GCVS period are of these
types: T CrB and SS Cyg. Where a close pair is named too, the star keeps an
orbital period; one GCVS brackets, as U Gem's `(105.2)`, is the time between
outbursts and is dropped.

A bare
transiting-planet host (GCVS EP with no superimposed intrinsic
pulsator, `isPlanetaryTransitOnly`) is dropped from the cross-match
entirely — its dip is extrinsic occlusion by a planet, not the star's
own output, and it is not a stellar multiple, so it earns neither an
intrinsic-variable ring/pulse nor multi-star wings and renders as an
ordinary star. `EP+DSCT` and the like keep the pulsator's ring.
The third claimant of
`FLAG_BINARY_PRIMARY` (the chart-mode wings bit), `pairVariableClaims`
(`../../multiplicity/binary-flags-pure.ts`), claims every
`pairComponent` record the geometric and CCDM claims left
(`multiplicity.primary.pair-variable` in build-counts). The two pair classes vary because
the pair turns, so the runtime suppresses their cosmetic pulsation and chart
ring by `isPairVariable` on the class. The fourth claimant covers
physical pairs none of these three reach — [Binary-primary claims](../../multiplicity/README.md#binary-primary-claims).

Both GCVS files are tracked via Git LFS rather than downloaded at build
time — they update rarely (yearly-ish). If bumping to a new GCVS
version, re-download from http://www.sai.msu.su/gcvs/ and replace the
existing files; LFS handles the large-blob storage on push.
