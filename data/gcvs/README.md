# GCVS 5.1 — General Catalogue of Variable Stars

Periodic-variable amplitudes + periods + cross-IDs. Gives the
catalogue its ~<!-- count:build-catalog/variableCount k2 -->4.6k<!-- /count --> variable stars. The renderer pulses
~<!-- count:build-catalog/pulsatingCount sig2 -->3,000<!-- /count --> of them (sinusoidal magnitude modulation + matching
disc-radius factor); the rest are eclipsing or ellipsoidal pairs.

```
gcvs5.txt      ~14 MB, LFS. Main catalogue (pipe-delimited fixed-width).
crossid.txt    ~12 MB, LFS. Hip/HD/Tyc/etc. → GCVS name mappings.
```

## Provenance

- **Maintainers**: Samus N. N., Kazarovets E. V., Durlevich O. V.,
  Kireeva N. N., Pastukhova E. N. and team at the Sternberg
  Astronomical Institute, Moscow.
- **Distribution**: http://www.sai.msu.su/gcvs/gcvs/.
- **Licence**: Free for research and educational use with
  attribution; cite [Samus 2017](/data/papers/index.md#samus2017).
- **Cadence**: yearly-ish; update by fetching the latest text files
  from the SAI mirror and replacing the files in place.

## Ingest

`scripts/catalog/parse/gcvs/gcvs-parse.ts`:

- `parseGcvsMain` extracts GCVS designation, period (days),
  magnitude amplitude (max-mag → min-mag-I) and epoch (`M0`, JD less
  2,400,000) per row. `M0` is a maximum on Cepheids and RR Lyrae, by its
  agreement with Gaia's
  ([Which maximum](/scripts/catalog/parse/pulsation-anchor/README.md#which-maximum));
  GCVS's own definition of it has not been read.
- `parseGcvsCrossref` reads `crossid.txt`; only `Hip` and `HD`
  prefixes are extracted, the two the join keys on.
- `gcvsIndex` (`gcvs-index.ts`) finds a star's entry by Gaia source,
  then HIP, then HD, refuses one GCVS puts elsewhere
  ([The position check](/scripts/catalog/parse/gcvs/README.md#the-position-check)),
  and `applyVariability` attaches it to each record.
- Rows without a parseable period, or with zero amplitude, keep their
  entry and state no variability (constant stars, supernovae, irregular
  variables we can't render periodically).

## Consumed by

- `scripts/catalog/parse/read-stars-inputs.ts` loads the index before the
  record walk, which reads a dust-dimmed star's type and its V at maximum light
  ([Dust-dimmed stars](/scripts/catalog/parse/gcvs/README.md#dust-dimmed-stars)),
  and a pulsating star's V range
  ([Pulsating stars](/scripts/catalog/photometry/README.md#pulsating-stars)).
- `scripts/binaries/load/reference-catalogs.ts`, for the same stars.
- `scripts/catalog/stages/sorted-stage.ts` (`applyVariability` attaches
  period + amplitude to each record).
- `scripts/catalog/parse/pulsation-anchor/` — `M0` anchors the phase of a
  Cepheid or RR Lyrae star Gaia gives no maximum for.
