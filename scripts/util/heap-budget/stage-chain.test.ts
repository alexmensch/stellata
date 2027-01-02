import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { heapCappedEnv } from './heap-budget-pure';
import { scriptStatus } from './heap-script-fixture';
import { stageChain } from './stage-chain';

const CAP_MIB = 64;
const STAGES = 6;

const withTables = (body: string): string => `
import { stageChain } from ${JSON.stringify(resolve(__dirname, 'stage-chain'))};
const table = (): number[][] => Array.from({ length: ${CAP_MIB / 4} }, (_, i) => new Array<number>(2 ** 17).fill(i + 0.5));
const next = (held: number[][]): number[][] => { if (held.length === 0) throw new Error('empty'); return table(); };
${body}
`;

describe('stageChain', () => {
  it('hands each stage what the one before it returned, awaited, and resolves to the last', async () => {
    const load = async () => ({ rows: [1, 2, 3] });
    const sum = ({ rows }: { rows: number[] }) => ({ total: rows.reduce((a, b) => a + b, 0) });
    const text = async ({ total }: { total: number }) => `total ${total}`;
    expect(await stageChain(load, sum, text)).toBe('total 6');
  });

  it('refuses, in the types, a hand-off with a field the next stage does not declare, and one missing a field it does', () => {
    const load = () => ({ rows: [1], table: new Map<string, number>() });
    const rowsOnly = ({ rows }: { rows: number[] }) => rows.length;
    const needsMore = ({ rows, counts }: { rows: number[]; table: Map<string, number>; counts: number }) => rows.length + counts;
    // @ts-expect-error `table` is held but not declared by its reader
    void (() => stageChain(load, rowsOnly));
    // @ts-expect-error `counts` is not handed on
    void (() => stageChain(load, needsMore));
  });

  it('holds no hand-off past the stage that reads it, where the same stages held in locals run out of heap', () => {
    const names = Array.from({ length: STAGES }, (_, i) => `t${i}`);
    const capped = heapCappedEnv(process.env, CAP_MIB);
    expect(scriptStatus(withTables(`await stageChain(table, ${names.slice(1).map(() => 'next').join(', ')});`), capped)).toBe(0);
    const locals = names.map((n, i) => `const ${n} = ${i === 0 ? 'table()' : `next(${names[i - 1]})`};`).join('\n');
    const held = withTables(`${locals}\nconsole.log(${names.map((n) => `${n}.length`).join(' + ')});`);
    expect(scriptStatus(held, capped)).not.toBe(0);
    expect(scriptStatus(held, process.env)).toBe(0);
  });
});
