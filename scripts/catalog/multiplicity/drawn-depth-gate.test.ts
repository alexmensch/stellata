// @reads-build

// Which kept pairs of the built catalogue are drawn apart in distance. See README.md#what-stays-apart.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { readCatalogColumns } from '../columns/catalog-columns';
import { readMultiplesTsv, type MultiplesTsvRow } from '../companions/multiples-row';
import { CATALOG_PAIR_ENDS } from '../companions/record-index/catalog-pair-ends-source';
import { wdsRootOf } from '../../binaries/component-tokens-pure';
import { SEPARATION_LIMIT_PC } from '../../binaries/optical/separation-pure';
import { groupBy } from '../../util/map-buckets-pure';
import { publicFile } from '../../util/paths';
import { BUILD_FILES } from '../../../src/catalog-format/pipeline-outputs/build-files';
import { CATALOG_MANIFEST_FILENAME } from '../../../src/catalog-format/record/catalog-pure';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogPairEnds);

interface DrawnPair {
  readonly systemId: string;
  readonly rows: readonly [MultiplesTsvRow, MultiplesTsvRow];
  readonly pc: readonly [number, number];
}

/** Pairs of one placed system drawn apart by a defect of their own. */
const NAMED: Readonly<Record<string, string>> = {
  '00315-6257-GH': 'F\'s inner orbit is also hung on FH, so H is drawn on F and not at its distance, G\'s',
};

const REASONS = ['own distances', 'one end unplaced', 'claimed by another system', 'named', 'unexplained'] as const;
type Reason = (typeof REASONS)[number];

describe.skipIf(skip)('drawn-depth gate', () => {
  let pairs: readonly DrawnPair[];
  let rootsOf: ReadonlyMap<string, ReadonlySet<string | null>>;

  const idsOf = (r: MultiplesTsvRow): string[] => [
    ...(r.gaiaSourceId === null ? [] : [`gaia:${r.gaiaSourceId}`]), ...(r.hip === null ? [] : [`hip:${r.hip}`]),
  ];

  beforeAll(async () => {
    const { x, y, z } = await readCatalogColumns(['x', 'y', 'z']);
    const pcOf = (i: number): number => Math.hypot(x[i], y[i], z[i]);
    const rows = readMultiplesTsv().filter((r) => r.orbitRole !== 'standalone');
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    pairs = [...groupBy(rows, (r) => r.systemId)].flatMap(([systemId, [primary, secondary]]) => {
      const e = ends.get(systemId);
      if (e === undefined || e.primary === null || e.secondary === null || e.primary === e.secondary) return [];
      return [{ systemId, rows: [primary, secondary] as const, pc: [pcOf(e.primary), pcOf(e.secondary)] as const }];
    });
    const roots = new Map<string, Set<string | null>>();
    for (const r of rows) for (const id of idsOf(r)) roots.set(id, (roots.get(id) ?? new Set()).add(wdsRootOf(r.systemId)));
    rootsOf = roots;
  });

  const claimedElsewhere = (r: MultiplesTsvRow): boolean => idsOf(r).some((id) => rootsOf.get(id)!.size > 1);

  /** Drawn off its row's distance, with a star another system claims: itself, or the one its record was minted off. */
  function followsClaim({ systemId, rows, pc }: DrawnPair, end: 0 | 1): boolean {
    const near = (d: number): boolean => Math.abs(d - pc[end]) <= SEPARATION_LIMIT_PC;
    if (near(rows[end].distPc!)) return false;
    return pairs.some((q) => wdsRootOf(q.systemId) === wdsRootOf(systemId)
      && ([0, 1] as const).some((side) => claimedElsewhere(q.rows[side]) && near(q.pc[side])));
  }

  function reasonFor(pair: DrawnPair): Reason {
    const [p, s] = pair.rows;
    if (p.distPc === null || s.distPc === null) return 'one end unplaced';
    if (p.distPc !== s.distPc) return 'own distances';
    if (pair.systemId in NAMED) return 'named';
    return followsClaim(pair, 0) || followsClaim(pair, 1) ? 'claimed by another system' : 'unexplained';
  }

  it('draws GJ 1245 A and B at one distance, 4.660 pc', () => {
    const gj1245 = pairs.find((p) => p.systemId === '19539+4425-AB')!;
    expect(gj1245.pc.map((d) => d.toFixed(3))).toEqual(['4.660', '4.660']);
  });

  it('draws no two stars of one placed system over 1 pc apart, but where another system claims one, or by name', () => {
    const apart = groupBy(pairs.filter(({ pc: [a, b] }) => Math.abs(a - b) > SEPARATION_LIMIT_PC), reasonFor);
    expect((apart.get('unexplained') ?? []).map((p) => p.systemId)).toEqual([]);
    expect(Object.fromEntries(REASONS.map((r) => [r, apart.get(r)?.length ?? 0]))).toEqual({
      'own distances': 26, 'one end unplaced': 6, 'claimed by another system': 22, named: Object.keys(NAMED).length, unexplained: 0,
    });
  });
});
