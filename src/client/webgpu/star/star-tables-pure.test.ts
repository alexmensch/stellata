import { describe, expect, it } from 'vitest';
import { STAR_STATIC_FIELDS } from '../star-attribute-roster';
import {
  STAR_STATIC_STRIDE, buildStaticTable, staticElement, staticSlot, type StaticFieldSources,
} from './star-tables-pure';

function sources(count: number, fill = 0): StaticFieldSources {
  return Object.fromEntries(
    STAR_STATIC_FIELDS.map((f) => [f, new Float32Array(count).fill(fill)]),
  ) as unknown as StaticFieldSources;
}

describe('static star table layout', () => {
  it('holds 13 fields in a 16-float record — whole vec4s', () => {
    expect(STAR_STATIC_FIELDS).toHaveLength(13);
    expect(STAR_STATIC_STRIDE).toBe(16);
    expect(STAR_STATIC_STRIDE % 4).toBe(0);
  });

  it('slots follow roster order and the element index follows the stride', () => {
    expect(staticSlot('iAbsmag')).toBe(0);
    expect(staticSlot('iPhasePerBlock')).toBe(10);
    expect(staticSlot('iNoLight')).toBe(11);
    expect(staticSlot('iPhaseAtJ2000')).toBe(12);
    expect(staticElement(3, 'iDistSol')).toBe(3 * 16 + 7);
  });

  it('interleaves each field into its slot', () => {
    const s = sources(4);
    (s.iAbsmag as Float32Array)[2] = 5.5;
    (s.iVarType as Float32Array)[1] = 1.5;
    (s.iNoLight as Float32Array)[3] = 1;
    const table = buildStaticTable(s, 4);
    expect(table).toHaveLength(64);
    expect(table[staticElement(2, 'iAbsmag')]).toBe(5.5);
    expect(table[staticElement(1, 'iVarType')]).toBe(1.5);
    expect(table[3 * STAR_STATIC_STRIDE + 11]).toBe(1);
    expect(table[2 * STAR_STATIC_STRIDE + 11]).toBe(0);
  });

  it('refuses a source whose length is not the star count', () => {
    const s = sources(4);
    (s as Record<string, ArrayLike<number>>).iCi = new Float32Array(3);
    expect(() => buildStaticTable(s, 4)).toThrow(/iCi/);
  });
});
