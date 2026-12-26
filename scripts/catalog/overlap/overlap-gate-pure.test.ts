import { describe, expect, it } from 'vitest';
import { R_SUN_PC } from '../../../src/astro-core/astronomy-constants';
import { FLAG_NO_LIGHT } from '../../../src/catalog-format/record/catalog-pure';
import {
  orbitChainExemption,
  overlapLabel,
  physicalOverlaps,
  shippedPosition,
  type OverlapExemption,
  type OverlapPosition,
  type OverlapRecord,
} from './overlap-gate-pure';
import { enterPhase } from '../record/record-phase';

function star(x: number, physicalRadius = 1): OverlapRecord {
  return { x, y: 10, z: 0, physicalRadius, flags: 0 };
}

const none = () => false;
const asStored: OverlapPosition = ({ x, y, z }) => ({ x, y, z });

function gate(records: OverlapRecord[], position = shippedPosition, exempt: OverlapExemption = none) {
  return physicalOverlaps(enterPhase('sorted', records), position, exempt);
}

describe('physicalOverlaps', () => {
  it('never counts a no-light record, whose radius is no measurement', () => {
    const dark: OverlapRecord = { ...star(5, Number.NaN), flags: FLAG_NO_LIGHT };
    expect(gate([star(5), dark, star(5)])).toEqual([[0, 2]]);
  });

  it('flags two stars whose discs intersect', () => {
    expect(gate([star(0), star(1.5 * R_SUN_PC)])).toEqual([[0, 1]]);
  });

  it('flags two unrelated records on one spot', () => {
    expect(gate([star(5), star(5)])).toEqual([[0, 1]]);
  });

  it('passes stars just clear of each other', () => {
    expect(gate([star(0), star(2.01 * R_SUN_PC)])).toEqual([]);
  });

  it('measures reach from the sum of both radii', () => {
    expect(gate([star(0, 100), star(100.5 * R_SUN_PC, 1)]))
      .toEqual([[0, 1]]);
  });

  it('judges the positions its caller gives', () => {
    const oneAuPc = 1 / 206264.806;
    const apart = [star(1000), star(1000 + oneAuPc)];
    expect(gate(apart, shippedPosition)).toEqual([[0, 1]]);
    expect(gate(apart, asStored)).toEqual([]);
  });

  it('returns index pairs in record order whatever the sweep order', () => {
    expect(gate([star(3 * R_SUN_PC), star(2.5 * R_SUN_PC)]))
      .toEqual([[0, 1]]);
  });
});

describe('orbitChainExemption', () => {
  it('exempts a collocated pair a renderable orbit animates apart', () => {
    expect(gate([star(5), star(5)], shippedPosition, orbitChainExemption([[1, 0]])))
      .toEqual([]);
  });

  it('exempts only the orbit pair, not a third star on the same spot', () => {
    expect(gate([star(5), star(5), star(5)], shippedPosition, orbitChainExemption([[0, 1]])))
      .toEqual([[0, 2], [1, 2]]);
  });

  it('exempts a chain of orbits, ancestor against descendant', () => {
    expect(gate([star(5), star(5), star(5)], shippedPosition, orbitChainExemption([[0, 1], [1, 2]])))
      .toEqual([]);
  });

  it('flags two siblings of one primary on one spot', () => {
    expect(gate([star(5), star(5), star(5)], shippedPosition, orbitChainExemption([[0, 1], [0, 2]])))
      .toEqual([[1, 2]]);
  });

  it('flags members of two separate hierarchies on one spot', () => {
    const records = [star(5), star(5), star(5), star(5)];
    expect(gate(records, shippedPosition, orbitChainExemption([[0, 1], [2, 3]])))
      .toEqual([[0, 2], [0, 3], [1, 2], [1, 3]]);
  });
});

describe('overlapLabel', () => {
  const rec = { syntheticId: null, gaiaSourceId: null, hip: null };

  it('names a record by its strongest identifier', () => {
    expect(overlapLabel({ ...rec, syntheticId: 'synth-W1-B', gaiaSourceId: 'g1' }, 7))
      .toBe('synth-W1-B');
    expect(overlapLabel({ ...rec, gaiaSourceId: 'g1', hip: 9 }, 7)).toBe('gaia g1');
    expect(overlapLabel({ ...rec, hip: 9 }, 7)).toBe('hip 9');
  });

  it('falls back to the record index when no identifier is carried', () => {
    expect(overlapLabel(rec, 7)).toBe('record 7');
  });
});
