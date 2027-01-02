import { describe, it, expect } from 'vitest';

import { FLAG_IS_SOL, FLAG_NO_LIGHT } from '../../../src/catalog-format/record/catalog-pure';
import { apparentVFromSol, assertSolFirst, sortIntoRecordOrder } from './record-order-pure';
import { enterPhase } from './record-phase';

describe('assertSolFirst', () => {
  it('passes only when the one record flagged Sol is record 0', () => {
    const flags = (...f: number[]) => f.map((x) => ({ flags: x }));
    expect(() => assertSolFirst(flags(FLAG_IS_SOL, 0))).not.toThrow();
    expect(() => assertSolFirst(flags(0, FLAG_IS_SOL, 0))).toThrow('it sorted to record 1');
    expect(() => assertSolFirst(flags(0, 0))).toThrow('found 0');
    expect(() => assertSolFirst(flags(FLAG_IS_SOL, FLAG_IS_SOL))).toThrow('found 2');
  });
});

describe('sortIntoRecordOrder', () => {
  const record = (x: number, absmag: number, flags = 0) => ({ x, y: 0, z: 0, absmag, flags });

  it('orders brightest-looking first, adds each A_V back, and hands on each record\'s key', () => {
    const sol = record(0, 4.83, FLAG_IS_SOL);
    const near = record(10, 5);
    const reddened = record(10, 1);
    const av = (r: { x: number; absmag: number }) => (r === reddened ? 6 : 0);
    const { sorted, sortedKey } = sortIntoRecordOrder(enterPhase('promoted', [near, reddened, sol]), av, () => false);
    expect([...sorted]).toEqual([sol, near, reddened]);
    expect(sortedKey).toEqual([apparentVFromSol(sol, 0), apparentVFromSol(near, 0), apparentVFromSol(reddened, 6)]);
  });

  it('puts the figure stars straight after Sol, brightest first, however faint they are', () => {
    const [sol, bright, faintFigure, figure] = [record(0, 4.83, FLAG_IS_SOL), record(10, 1), record(10, 9), record(10, 3)];
    const { sorted } = sortIntoRecordOrder(enterPhase('promoted', [bright, faintFigure, figure, sol]), () => 0, (r) => r === figure || r === faintFigure);
    expect([...sorted]).toEqual([sol, figure, faintFigure, bright]);

    const dark = record(1, NaN, FLAG_NO_LIGHT);
    expect([...sortIntoRecordOrder(enterPhase('promoted', [dark, bright, sol]), () => 0, (r) => r === dark).sorted]).toEqual([sol, bright, dark]);
  });

  it('throws on a non-finite key before sorting, and unless Sol sorts first', () => {
    expect(() => sortIntoRecordOrder(enterPhase('promoted', [record(0, 4.83, FLAG_IS_SOL), record(10, NaN)]), () => 0, () => false))
      .toThrow('Record 1 has a non-finite apparent V sort key');
    expect(() => sortIntoRecordOrder(enterPhase('promoted', [record(10, 5)]), () => 0, () => false)).toThrow('found 0');
  });

  it('sorts no-light records after every lit one, in input order, and keys only the lit', () => {
    const sol = record(0, 4.83, FLAG_IS_SOL);
    const faint = record(1000, 10);
    const darkA = record(1, NaN, FLAG_NO_LIGHT);
    const darkB = record(2, -30, FLAG_NO_LIGHT);
    const seen: unknown[] = [];
    const { sorted, sortedKey } = sortIntoRecordOrder(
      enterPhase('promoted', [darkA, faint, darkB, sol]),
      (r) => { seen.push(r); return 0; },
      () => false,
    );
    expect([...sorted]).toEqual([sol, faint, darkA, darkB]);
    expect(sortedKey).toEqual([apparentVFromSol(sol, 0), apparentVFromSol(faint, 0)]);
    expect(seen).not.toContain(darkA);
    expect(seen).not.toContain(darkB);
  });
});
