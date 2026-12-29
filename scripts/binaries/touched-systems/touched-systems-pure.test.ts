import { describe, expect, it } from 'vitest';

import { MULTIPLES_HEADER, multiplesLine } from '../multiples-tsv-fixture';
import { touchedSystems } from './touched-systems-pure';

type Cells = Parameters<typeof multiplesLine>[0];
const table = (...rows: Cells[]) => new TextEncoder().encode([MULTIPLES_HEADER, ...rows.map(multiplesLine), ''].join('\n'));
const pair = (dist_pc: string, cells: Cells = {}): Cells => ({ system_id: '16468+0821-AB,C', comp: 'C', orbit_role: 'secondary', dist_pc, ...cells });
const alone = (dist_pc: string): Cells => ({ system_id: '04153-0739-_C', comp: 'C', orbit_role: 'standalone', dist_pc });
const other: Cells = { system_id: '00001+0001-AB', dist_pc: '10' };

describe('touchedSystems', () => {
  it.each([
    ['a pair gained', [], [pair('10')], ['16468+0821']],
    ['a pair lost', [pair('10')], [], ['16468+0821']],
    ['a distance over 1.1 times', [pair('10')], [pair('11.1')], ['16468+0821']],
    ['a distance under 1 / 1.1', [pair('11.1')], [pair('10')], ['16468+0821']],
    ['a distance inside 1.1 times', [pair('10')], [pair('10.9')], []],
    ['a distance gained', [pair('')], [pair('10')], ['16468+0821']],
    ['a distance lost', [pair('10')], [pair('')], ['16468+0821']],
    ['no distance on either side', [pair('')], [pair('')], []],
    ['a standalone row\'s distance', [alone('38418.4')], [alone('13500.2')], ['04153-0739']],
    ['a standalone row gained', [], [alone('10')], []],
    ['a cell nothing reads', [pair('10')], [pair('10', { spect: 'K2' })], []],
  ] satisfies [string, Cells[], Cells[], string[]][])('%s', (_, before, after, touched) => {
    expect(touchedSystems(table(other, ...before), table(other, ...after))).toEqual(touched);
  });

  it('reads a copy whose other columns differ from the codec\'s', () => {
    const older = new TextEncoder().encode('comp\tsystem_id\tretired\torbit_role\tdist_pc\nC\t16468+0821-AB,C\tx\tsecondary\t10\n');
    expect(touchedSystems(older, table(pair('10')))).toEqual([]);
  });

  it('refuses an unresolved LFS pointer', () => {
    const pointer = new TextEncoder().encode('version https://git-lfs.github.com/spec/v1\n');
    expect(() => touchedSystems(pointer, table(other))).toThrow('multiples.tsv');
  });
});
