// The step table: one entry per producer of a file the build or a pull depends on. See README.md#the-step-table--stepsts.

import { MANUAL_STEPS } from './manual-step-outputs';
import type { StepTable, BuildStep } from './step-table-pure';
import { registryPaths, REGISTRY_PARTITIONS } from '../../../src/catalog-format/pipeline-outputs/data-files';

/** A `data/<layer>` → `public/` copy: `scripts/<layer>/sync-<layer>.ts` over its `<layer>-mirror-outputs.ts`. */
const mirrorStep = (layer: string): BuildStep => ({
  name: `build:${layer}-sync`,
  kind: 'build',
  language: 'ts',
  entry: `scripts/${layer}/sync-${layer}.ts`,
  outputs: { module: `scripts/${layer}/${layer}-mirror-outputs.ts`, name: 'MIRROR_OUTPUTS' },
});

export const MIRROR_STEPS: readonly BuildStep[] = ['dust', 'probes', 'ephemerides', 'local-bubble', 'cloud-surfaces', 'textures'].map(mirrorStep);

export const STEPS: StepTable = {
  steps: [
    {
      name: 'build:binaries',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/binaries/build-binaries.ts',
      outputs: { module: 'scripts/binaries/binaries-outputs.ts', name: 'BINARIES_OUTPUTS' },
      heap: 'ci-budget',
    },
    {
      name: 'lineage:codes',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/lineage/reason-codes/generate-reason-codes.ts',
      outputs: { module: 'scripts/catalog/lineage/reason-codes/reason-codes-outputs.ts', name: 'REASON_CODES_OUTPUTS' },
    },
    {
      name: 'build:classic-ids',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/classic-ids/build-classic-id-overlay.ts',
      outputs: { module: 'scripts/catalog/classic-ids/classic-id-overlay-outputs.ts', name: 'CLASSIC_ID_OUTPUTS' },
      heap: 'ci-budget',
    },
    {
      name: 'build:wgsn',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/naming/build-wgsn-tables.ts',
      outputs: { module: 'scripts/catalog/naming/wgsn-tables-outputs.ts', name: 'WGSN_OUTPUTS' },
    },
    {
      name: 'build:astrometry-request',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/astrometry-request/export-astrometry-request.ts',
      outputs: { module: 'scripts/catalog/astrometry-request/astrometry-request-outputs.ts', name: 'ASTROMETRY_REQUEST_OUTPUTS' },
      heap: 'ci-budget',
    },
    {
      name: 'build:membership',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/membership/build-membership-manifest.ts',
      outputs: { module: 'scripts/catalog/membership/membership-manifest-outputs.ts', name: 'MEMBERSHIP_OUTPUTS' },
      heap: 'ci-budget',
    },
    {
      name: 'build:errata',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/errata/build-errata.ts',
      outputs: { module: 'scripts/catalog/errata/errata-outputs.ts', name: 'ERRATA_OUTPUTS' },
    },
    {
      name: 'build:catalog',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/catalog/build-catalog.ts',
      outputs: { module: 'scripts/catalog/catalog-outputs.ts', name: 'CATALOG_OUTPUTS' },
      heap: 'ci-budget',
    },
    {
      name: 'build:binaries-runtime',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/binaries/runtime/build-runtime-binaries.ts',
      outputs: { module: 'scripts/binaries/runtime/runtime-binaries-outputs.ts', name: 'RUNTIME_BINARIES_OUTPUTS' },
    },
    {
      name: 'build:clouds',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/clouds/build-clouds.ts',
      outputs: { module: 'scripts/clouds/clouds-outputs.ts', name: 'CLOUDS_OUTPUTS' },
    },
    {
      name: 'build:local-group',
      kind: 'build',
      language: 'ts',
      entry: 'scripts/local-group/build-local-group.ts',
      outputs: { module: 'scripts/local-group/local-group-outputs.ts', name: 'LOCAL_GROUP_OUTPUTS' },
    },
    ...MIRROR_STEPS,
    ...MANUAL_STEPS,
  ],
  registryFiles: REGISTRY_PARTITIONS.flatMap((p) => [registryPaths(p).ledger, registryPaths(p).events]),
};
