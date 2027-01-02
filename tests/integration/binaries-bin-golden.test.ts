// binaries.bin golden: the pair resolution, the relation decision and the runtime encoder on a committed fixture, byte for byte. See /scripts/binaries/runtime/golden/README.md.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { parseBinaries } from '../../src/client/binaries/binaries-loader';
import {
  HEADER_SIZE, RECORD_LAYOUT, RECORD_SIZE,
} from '../../src/catalog-format/binaries/binaries-format';
import { MULTIPLES_TSV } from '../../scripts/binaries/multiples-tsv';
import { encodeRuntimeBinaries, type RuntimeBinaries } from '../../scripts/binaries/runtime/runtime-binaries-pure';
import { foldStageLines, type LineageLine } from '../../scripts/catalog/lineage/lineage-row-pure';
import { parseCatalogRowIndexMap } from '../../scripts/catalog/companions/record-index/catalog-row-index-map-pure';
import {
  parseCatalogPairEnds, serializeCatalogPairEnds,
} from '../../scripts/catalog/companions/record-index/pair-ends-pure';
import { resolvePairs } from '../../scripts/catalog/companions/record-index/pair-resolution-pure';
import { decideRelations } from '../../scripts/catalog/companions/relations/relations-pure';
import { RUNTIME_PAIRS_CODES, runtimePairsLineageLines } from '../../scripts/catalog/companions/relations/runtime-pairs-lineage-pure';
import { pairsFromRows } from '../../scripts/binaries/pairs-pure';
import { REPO_ROOT } from '../../scripts/util/paths';
import { hashBytes } from '../../scripts/util/stamp-hash';

const HERE = resolve(REPO_ROOT, 'scripts/binaries/runtime/golden');
const FIXTURE_MULTIPLES = join(HERE, 'fixture-multiples.tsv');
const FIXTURE_ROW_INDEX_MAP = join(HERE, 'fixture-row-index-map.json');
const GOLDEN = join(HERE, 'binaries.golden.bin');
const UPDATE_ENV_VAR = 'UPDATE_BINARIES_GOLDEN';
const UPDATE_COMMAND = `${UPDATE_ENV_VAR}=1 pnpm vitest run tests/integration/binaries-bin-golden.test.ts`;
/** Algol, by its Aa2. */
const ECLIPSING = new Map([['03082+4057-Aa1,2', new Set(['primary' as const])]]);
const EXPECTED_COUNTS = {
  pairs_with_orbit: 24,
  pairs_with_inclination: 20,
  pairs_inner_of_hierarchy: 23,
  pairs_eclipsing: 1,
};
const EXPECTED_FATES = {
  'runtime-pairs.emitted': 65,
  'runtime-pairs.dropped.primary-unresolved': 12,
  'runtime-pairs.dropped.secondary-unresolved': 9,
  'runtime-pairs.dropped.degenerate-idx': 1,
  'runtime-pairs.dropped.same-relation-alias': 3,
  'runtime-pairs.dropped.duplicate-relation': 1,
};

function fieldAt(recordOffset: number): string {
  const fields = Object.entries(RECORD_LAYOUT).map(([name, { offset }]) => [name, offset] as const);
  return fields.reduce((best, entry) =>
    entry[1] <= recordOffset && entry[1] > best[1] ? entry : best)[0];
}

function describeFirstDifference(actual: Uint8Array, golden: Uint8Array): string | null {
  const n = Math.min(actual.length, golden.length);
  for (let i = 0; i < n; i++) {
    if (actual[i] === golden[i]) continue;
    if (i < HEADER_SIZE) return `header byte ${i} differs`;
    const record = Math.floor((i - HEADER_SIZE) / RECORD_SIZE);
    const field = fieldAt((i - HEADER_SIZE) % RECORD_SIZE);
    return `byte ${i} differs: record ${record}, field ${field}`;
  }
  return actual.length === golden.length
    ? null
    : `length ${actual.length} vs golden ${golden.length}`;
}

describe('binaries.bin golden', () => {
  let encoded: RuntimeBinaries;
  let lineage: LineageLine[];
  beforeAll(() => {
    const rows = MULTIPLES_TSV.parse(readFileSync(FIXTURE_MULTIPLES, 'utf8'));
    const map = parseCatalogRowIndexMap(readFileSync(FIXTURE_ROW_INDEX_MAP, 'utf8'));
    const resolved = resolvePairs(pairsFromRows(rows), map);
    const { relations, fates } = decideRelations(resolved);
    lineage = runtimePairsLineageLines(resolved, fates);
    const pairEnds = parseCatalogPairEnds(serializeCatalogPairEnds({
      multiplesSha1: map.multiplesSha1, pairs: new Map(resolved.map((r) => [r.pair.systemId, r.rendered])), relations, eclipsing: ECLIPSING,
    }));
    encoded = encodeRuntimeBinaries(rows, pairEnds);
  });

  it('the fixture exercises every count', () => {
    expect(encoded.counts).toEqual(EXPECTED_COUNTS);
    expect(foldStageLines(RUNTIME_PAIRS_CODES, lineage)).toEqual(EXPECTED_FATES);
    for (const count of [...Object.values(EXPECTED_COUNTS), ...Object.values(EXPECTED_FATES)]) expect(count).toBeGreaterThan(0);
  });

  it('the encoder reproduces the committed golden byte for byte', () => {
    if (process.env[UPDATE_ENV_VAR] === '1') writeFileSync(GOLDEN, encoded.bytes);
    expect(
      existsSync(GOLDEN),
      `${GOLDEN} missing; write it with ${UPDATE_COMMAND}`,
    ).toBe(true);
    const difference = describeFirstDifference(encoded.bytes, readFileSync(GOLDEN));
    expect(
      difference,
      `re-baseline with ${UPDATE_COMMAND} only when the change is meant to alter binaries.bin`,
    ).toBeNull();
  });

  it('the fixture map was built from the fixture multiples.tsv', () => {
    const map = parseCatalogRowIndexMap(readFileSync(FIXTURE_ROW_INDEX_MAP, 'utf8'));
    expect(map.multiplesSha1).toBe(hashBytes(readFileSync(FIXTURE_MULTIPLES)));
  });

  it('the loader parses the golden', () => {
    const golden = readFileSync(GOLDEN);
    const buf = golden.buffer.slice(golden.byteOffset, golden.byteOffset + golden.byteLength);
    expect(parseBinaries(buf).relations.length).toBe(EXPECTED_FATES['runtime-pairs.emitted']);
  });
});
