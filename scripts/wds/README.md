# WDS — the summary and ORB6 readers

The TypeScript readers of the Washington Double Star summary and the Sixth
Orbit Catalog (`data/wds/`, [their provenance](/data/wds/README.md)), and the
one parse of a WDS pair's `components` field. Three steps read them: the
binaries pipeline's Stage 1 ([`../binaries/load/`](../binaries/load/README.md)),
the SIMBAD WDS cross-ID pull
([`../refresh/simbad-wds-xids/`](../refresh/simbad-wds-xids/README.md)) and the
errata register, which reads ORB6's periods as printed
([`../catalog/errata/`](../catalog/errata/README.md)). So they live in no
step's folder and import nothing from any.

## Files in this area

```
scripts/wds/
  wds-pure.ts (+ test)   parseWdsSumm, parseOrb6 (the fixed-width formats),
                         splitComponents (a components field as its two
                         tokens), dedupWdsPairRows (the duplicate-row
                         collapse over each WDS key's group, a decision
                         per row) and measuredOffset (a row's ρ > 0 and θ,
                         or null), which every (ρ, θ) consumer reads;
                         wdsIdPosition, a WDS id's own coordinates.
  wds-source.ts          WDS_SUMM, and
  orb6-source.ts         ORB6: the two files, declared apart so a step
                         reading one does not declare the other, each
                         keyed by wdsPairRowKey (wds_id/discoverer/
                         components as printed), a group key: each file
                         prints some pairs on several rows
                         (../util/sources/README.md#sourcerowref).
                         Every WdsPair and Orb6Entry carries its `origin`,
                         stamped at parse: its key's group of rows. A
                         binaries-synthesized pair's is the ORB6, MSC or
                         Gaia NSS group it stands for; curated ORB6 letters
                         never change an entry's origin.
  wds-fixture.ts         Test-only WdsPair and Orb6Entry builders.
```

## How the readers read

The cell rules are the one reader's
([Reading a table](../util/tsv/README.md#reading-a-table)), plus `.` — the
catalogues' explicit "no value" — and the two ρ / θ sentinels: a negative
value, and ρ's `999.9` field overflow (`WDS_RHO_OVERFLOW_SENTINEL_ARCSEC`),
both read as no measurement. The summary prints ρ to one decimal
(`WDS_SUMM_RHO_STEP_ARCSEC`) and θ to the degree (`WDS_SUMM_THETA_STEP_DEG`),
so a printed ρ stands for ±0.05″; the catalogue invariants' rule 4 allows that
much on the sky. A row with no WDS id or discoverer is skipped. A
precise-coordinate fill under `WDS_SUMM_PRECISE_COORD_FLOOR`, or an ORB6
period fill under `ORB6_PERIOD_COVERAGE_FLOOR`, throws: the fixed-width
offsets moved. A file parsing to no rows throws on the same floor.

## The components field

`splitComponents` is the one split of it. A
blank field is WDS's implied single A,B pair and answers null, as does a form
with no confident split (`ABC`, three comma-separated tokens), so a summary
row splits the same way in both steps.
The truncated secondary (`Aa1,2`) comes back as written; re-anchoring it is
`pairComponentTokens` in `../binaries/component-tokens-pure.ts`.
