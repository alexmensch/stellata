// Build public/binaries.bin from multiples.tsv and the catalogue's relations. See README.md#runtime-side-artifact.

import { relative } from 'node:path';

import { CATALOG_PAIR_ENDS } from '../../catalog/companions/record-index/catalog-pair-ends-source';
import { emitArtifacts } from '../../util/emit-artifacts';
import { REPO_ROOT } from '../../util/paths';
import { countSnapshotCheck } from '../../util/snapshot-check';
import { handedFileHash, stepInputHashes } from '../../util/step-input-hashes';
import { readArtifact } from '../../util/sources/source';
import { MULTIPLES_TSV } from '../multiples-tsv';
import { RUNTIME_BINARIES_COUNTS } from './build-runtime-binaries-expected-json';
import { RUNTIME_BINARIES_OUTPUTS } from './runtime-binaries-outputs';
import { encodeRuntimeBinaries, multiplesHandshake } from './runtime-binaries-pure';

const log = (msg: string): void => console.log(`[build-runtime-binaries] ${msg}`);

export function main(): void {
  const rows = readArtifact(MULTIPLES_TSV);
  const pairEnds = CATALOG_PAIR_ENDS.read();
  const { bytes, counts: c } = encodeRuntimeBinaries(rows, pairEnds);
  log(`${pairEnds.relations.length.toLocaleString()} relations of ${pairEnds.pairs.size.toLocaleString()} pairs; ${c.pairs_inner_of_hierarchy.toLocaleString()} nest inside another`);
  log(`orbit coverage: ${c.pairs_with_orbit.toLocaleString()} with elements (${c.pairs_with_inclination.toLocaleString()} with inclination); ${c.pairs_eclipsing} eclipse their GCVS star`);
  emitArtifacts({
    outputs: RUNTIME_BINARIES_OUTPUTS,
    files: { binaries: bytes },
    checks: [
      multiplesHandshake(pairEnds.multiplesSha1, handedFileHash(stepInputHashes(), MULTIPLES_TSV.file)),
      countSnapshotCheck(RUNTIME_BINARIES_COUNTS, {
        actual: { stages: { encode: c } },
        failureLabel: 'build-runtime-binaries count',
      }),
    ],
  });
  log(`wrote ${relative(REPO_ROOT, RUNTIME_BINARIES_OUTPUTS.files.binaries)} (${(bytes.length / 1024).toFixed(1)} KB)`);
}
