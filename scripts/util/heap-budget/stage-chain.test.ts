import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { tsxCommand } from '../../pipeline/processes';
import { heapCappedEnv } from './heap-budget-pure';
import { stageChain } from './stage-chain';

const CAP_MIB = 64;
const STAGES = 6;
const dir = mkdtempSync(join(tmpdir(), 'stage-chain-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function runCapped(name: string, body: string): number | null {
  const script = join(dir, `${name}.mts`);
  writeFileSync(script, `
import { stageChain } from ${JSON.stringify(resolve(__dirname, 'stage-chain'))};
const table = (): number[][] => Array.from({ length: ${CAP_MIB / 4} }, (_, i) => new Array<number>(2 ** 17).fill(i + 0.5));
const next = (held: number[][]): number[][] => { if (held.length === 0) throw new Error('empty'); return table(); };
${body}
`);
  return spawnSync(...tsxCommand([script]), { env: heapCappedEnv(process.env, CAP_MIB), stdio: 'ignore' }).status;
}

describe('stageChain', () => {
  it('hands each stage what the one before it returned, awaited, and resolves to the last', async () => {
    const load = async () => ({ rows: [1, 2, 3] });
    const sum = ({ rows }: { rows: number[] }) => ({ total: rows.reduce((a, b) => a + b, 0) });
    const text = async ({ total }: { total: number }) => `total ${total}`;
    expect(await stageChain(load, sum, text)).toBe('total 6');
  });

  it('refuses, in the types, a hand-off with a field the next stage does not read, and one missing a field it does', () => {
    const load = () => ({ rows: [1], table: new Map<string, number>() });
    const rowsOnly = ({ rows }: { rows: number[] }) => rows.length;
    const needsMore = ({ rows, counts }: { rows: number[]; table: Map<string, number>; counts: number }) => rows.length + counts;
    // @ts-expect-error `table` is held but never read
    void (() => stageChain(load, rowsOnly));
    // @ts-expect-error `counts` is not handed on
    void (() => stageChain(load, needsMore));
  });

  it('holds no hand-off past the stage that reads it, where the same stages held in locals run out of heap', () => {
    const names = Array.from({ length: STAGES }, (_, i) => `t${i}`);
    expect(runCapped('chained', `await stageChain(table, ${names.slice(1).map(() => 'next').join(', ')});`)).toBe(0);
    const locals = names.map((n, i) => `const ${n} = ${i === 0 ? 'table()' : `next(${names[i - 1]})`};`).join('\n');
    expect(runCapped('held', `${locals}\nconsole.log(${names.map((n) => `${n}.length`).join(' + ')});`)).not.toBe(0);
  });
});
