// How long each slow test file takes on a CI runner. See README.md#test-groups.

export const TEST_SECONDS: ReadonlyMap<string, number> = new Map([
  ['scripts/binaries/build-binaries-nss-tie-order.test.ts', 88],
  ['scripts/binaries/build-binaries.test.ts', 122],
  ['scripts/build-seed.test.ts', 16],
  ['scripts/catalog/classic-ids/crossed-hd/crossed-hd-pure.test.ts', 13],
  ['scripts/catalog/classic-ids/parity-ledger.test.ts', 5],
  ['scripts/catalog/companions/eclipsing-pair/coincidence-rate-gate.test.ts', 7],
  ['scripts/catalog/companions/record-index/pair-ends-gate.test.ts', 5],
  ['scripts/catalog/lineage/trace/trace.test.ts', 14],
  ['scripts/catalog/membership/magnitude-term/magnitude-term-gate.test.ts', 19],
  ['scripts/catalog/membership/membership-manifest-gate.test.ts', 104],
  ['scripts/catalog/membership/merge-derivation/cell-dispositions-pure.test.ts', 7],
  ['scripts/catalog/membership/positional-witness/positional-witness-spread.test.ts', 15],
  ['scripts/catalog/photometry/gaia-photometry/colour-errors.test.ts', 10],
  ['scripts/catalog/simbad/simbad-tyc-hd-parse.test.ts', 19],
  ['scripts/catalog/validate/identified-brightness.test.ts', 6],
  ['scripts/catalog/validate/known-stars.test.ts', 5],
  ['scripts/heavy.test.ts', 18],
  ['scripts/pipeline/record-step.test.ts', 21],
  ['scripts/pipeline/runner.test.ts', 16],
  ['scripts/pipeline/step-table/steps.test.ts', 73],
  ['scripts/refresh/magnitude/deep-population.test.ts', 5],
  ['scripts/refresh/magnitude/magnitude.test.ts', 10],
  ['scripts/refresh/pull/incremental-pulls.test.ts', 61],
  ['scripts/refresh/simbad-idents/refresh-simbad-idents.test.ts', 6],
  ['scripts/refresh/simbad-tyc-hd/refresh-simbad-tyc-hd.test.ts', 9],
  ['scripts/refresh/simbad-values/refresh-simbad-values.test.ts', 6],
  ['scripts/sid/sibling-allocation.test.ts', 14],
  ['src/client/milkyway/band-peak-pure.test.ts', 6],
  ['tests/artifact-freshness.test.ts', 10],
  ['tests/integration/local-group-emission-calibration.test.ts', 27],
  ['tests/integration/multi-star-regression.test.ts', 25],
  ['tests/pr-body-guard.test.ts', 16],
  ['tests/sid-ledger-guard.test.ts', 7],
]);

/** The mean of every other file, its import included. */
const OTHER_FILE_SECONDS = 0.3;

export const secondsOf = (file: string): number => TEST_SECONDS.get(file) ?? OTHER_FILE_SECONDS;
