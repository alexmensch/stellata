import { describe, expect, it } from 'vitest';

import { glieseTsv } from '../../gliese-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { heldKeys } from './addition-items-pure';

describe('heldKeys', () => {
  const gliese = parseGlieseTsv(glieseTsv('Gl 170\tA\t9.0\t\t\t\t\t\t100'), GLIESE);
  const record = (gl: string) => ({ tyc: '1-1-1', hip: '10', hd: '', hr: '', gl });

  it('holds a GJ V/70A prints under its bare number, so the system counts as held', () => {
    expect([...heldKeys([record('Gl 170A')], gliese).glKeys]).toContain('170');
  });

  it('leaves out a GJ only CNS5 issues, keeping the record\'s other identifiers', () => {
    const held = heldKeys([record('GJ 9681A')], gliese);
    expect(held.glKeys.size).toBe(0);
    expect([[...held.tyc], [...held.hip]]).toEqual([['1-1-1'], [10]]);
  });
});
