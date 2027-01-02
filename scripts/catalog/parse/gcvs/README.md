# GCVS variability cross-match

Parsing `data/gcvs/` and cross-matching it onto catalog records: which
stars are named as variables, and which of those carry a period the
renderer can pulsate. `readGcvsIndex` is the one way to a star's entry;
`../read-stars-inputs.ts` loads it before the walk, and
`../../stages/sorted-stage.ts` attaches the names and periods from the same
index. The row walk that owns everything else about a record is `../README.md`.

## Files in this area

```
scripts/catalog/parse/gcvs/
  gcvs-source.ts           GCVS / GCVS_CROSSID, the two frozen files
                           declared (../../../util/sources/).
  gcvs-parse.ts (+ test)   parseGcvsMain / parseGcvsCrossref (the two
                           frozen-file readers) with their cell parsers,
                           classifyGcvsVarType and isPlanetaryTransitOnly,
                           bridgeGcvsByGaia, and
                           applyVariability — the post-sort walk that
                           attaches names and pulsation, returning
                           GcvsCounts, the snapshot's gcvs count block
                           (gcvsSummary is its log line).
  gcvs-index.ts            gcvsIndex, the one match of a star to its entry
                           (Gaia source, then HIP, then HD), and
                           readGcvsIndex, which builds it from both files.
```

`parseGcvsMain` + `parseGcvsCrossref` read two files from `data/`:

- `gcvs5.txt` — pipe-delimited fixed-width; we pull the GCVS designation,
  period (days), and magnitude amplitude (from max-mag / min-mag-I).
  A row without a parseable period, or with zero amplitude, keeps its entry
  and states no variability (constant stars, supernovae, irregular variables
  we can't render periodically).
- `crossid.txt` — maps foreign-catalogue IDs (`Hip nnnn`, `HD nnnn`, …)
  to GCVS designations. Only `Hip` and `HD` are extracted since the spine
  carries those.

`applyVariability` then walks the post-sort catalog and for each star
resolves a GCVS name (gaia_source_id first, then HIP, then HD), then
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
  when the GCVS main table gave that name a parseable period+amplitude
  (~<!-- count:build-catalog/gcvsMatched k2 -->4.6k<!-- /count -->, `gcvsMatched`). Aperiodic variables — flare stars
  (Proxima = V0645 Cen), RCB (R CrB), irregular (T Tau), novae
  (V1500 Cyg) — are named for search but never pulsate.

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
(`pairVariableWinged` in build-counts). The two pair classes vary because
the pair turns, so the runtime suppresses their cosmetic pulsation and chart
ring by `isPairVariable` on the class. The fourth claimant covers
physical pairs none of these three reach — [Binary-primary claims](../../multiplicity/README.md#binary-primary-claims).

Both GCVS files are tracked via Git LFS rather than downloaded at build
time — they update rarely (yearly-ish). If bumping to a new GCVS
version, re-download from http://www.sai.msu.su/gcvs/ and replace the
existing files; LFS handles the large-blob storage on push.
