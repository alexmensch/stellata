import { describe, expect, it } from 'vitest';
import { multiplesRow } from '../multiples-fixture';
import { systemRows } from './system-members-pure';

const row = (systemId: string, comp: string, orbitRole: 'primary' | 'secondary' | 'standalone', distPc: number | null) => (
  multiplesRow({ systemId, comp, orbitRole, distPc })
);
/** Each system's rows, as `<system_id>/<comp>`. */
const systems = (rows: ReturnType<typeof row>[]): string[][] => {
  const of = new Map<number, string[]>();
  for (const { row: r, system } of systemRows(rows)) of.set(system, [...of.get(system) ?? [], `${r.systemId}/${r.comp}`]);
  return [...of.values()];
};

describe('systemRows', () => {
  it('joins a kept pair whose rows state no distance, or two', () => {
    expect(systems([
      row('10310-2138-AC', 'A', 'primary', null), row('10310-2138-AC', 'C', 'secondary', 34),
    ])).toHaveLength(1);
    expect(systems([
      row('03454+7259-AB', 'A', 'primary', 25.6), row('03454+7259-AB', 'B', 'secondary', 25.6),
      row('03454+7259-AC', 'A', 'primary', 25.6), row('03454+7259-AC', 'C', 'secondary', 25.7),
    ])).toHaveLength(1);
  });

  it('joins a standalone row at the system\'s distance, and leaves one at another, or with none, apart', () => {
    expect(systems([
      row('22329+5348-Aa,Ab', 'Aa', 'primary', 21.8), row('22329+5348-Aa,Ab', 'Ab', 'secondary', 21.8),
      row('22329+5348-_A', 'A', 'standalone', 21.8), row('22329+5348-_B', 'B', 'standalone', 1092), row('22329+5348-_C', 'C', 'standalone', null),
    ]).map((s) => s.length)).toEqual([3, 1, 1]);
  });

  it('never joins two WDS ids at one distance', () => {
    expect(systems([row('00001+0001-_A', 'A', 'standalone', 50), row('00002+0002-_A', 'A', 'standalone', 50)])).toHaveLength(2);
  });
});
