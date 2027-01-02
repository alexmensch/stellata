import { describe, expect, it } from 'vitest';

import { heapCappedEnv } from './heap-budget-pure';
import { scriptStatus } from './heap-script-fixture';

const CAP_MIB = 64;

/** Exit status of a tsx process that holds `liveMib` MiB of doubles on the V8 heap at once. */
const holdLive = (liveMib: number, env: NodeJS.ProcessEnv): number | null => scriptStatus(`
const held: number[][] = [];
for (let i = 0; i < ${liveMib}; i++) held.push(new Array<number>(2 ** 17).fill(i + 0.5));
console.log(held.length);
`, env);

describe('heapCappedEnv under tsx', () => {
  it('fails a step whose live peak is above the cap, and passes one below it', () => {
    expect(holdLive(CAP_MIB / 4, heapCappedEnv(process.env, CAP_MIB))).toBe(0);
    expect(holdLive(CAP_MIB * 2, heapCappedEnv(process.env, CAP_MIB))).not.toBe(0);
    expect(holdLive(CAP_MIB * 2, process.env)).toBe(0);
  });
});
