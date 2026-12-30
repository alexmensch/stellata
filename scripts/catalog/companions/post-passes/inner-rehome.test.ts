import { describe, expect, it } from 'vitest';
import { AU_PER_PC } from '../../../../src/astro-core/astronomy-constants';
import { makeStar, moving } from '../../parse/star-fixture';
import { MintedIds } from '../identity/row-identity';
import { multiplesRow } from '../multiples-fixture';
import { ComponentSlots, parentRecordIdx, reHomeInnerPairs } from './inner-rehome';

describe('parentRecordIdx', () => {
  it('is the parent letter\'s record, and none where the walk placed none or for a top-level letter', () => {
    const primary = (comp: string) => multiplesRow({ systemId: '10000+0000-Ca,Cb', comp });
    const slots = new ComponentSlots();
    slots.claimBySecondary('10000+0000', 'C', 4);
    expect(parentRecordIdx(primary('Ca'), slots, new MintedIds())).toBe(4);
    expect(parentRecordIdx(primary('Ba'), slots, new MintedIds())).toBeUndefined();
    expect(parentRecordIdx(primary('C'), slots, new MintedIds())).toBeUndefined();
  });
});

describe('ComponentSlots', () => {
  it('keeps a primary\'s first claim but lets a secondary overwrite it', () => {
    const slots = new ComponentSlots();
    slots.claimByPrimary('root', 'B', 1);
    slots.claimByPrimary('root', 'B', 2);
    expect(slots.get('root', 'B')).toBe(1);
    slots.claimBySecondary('root', 'B', 3);
    expect(slots.get('root', 'B')).toBe(3);
    slots.claimBySecondary(null, 'C', 4);
    expect(slots.get(null, 'C')).toBeUndefined();
  });
});

describe('reHomeInnerPairs', () => {
  it('places an inner secondary off its parent component by its orbit, with its velocity', () => {
    const castorA = makeStar({ x: 15, motion: moving(1) });
    const castorB = makeStar({ x: 15.001, motion: moving(2) });
    const bb = makeStar({ x: 15, motion: moving(1) });
    const stars = [castorA, castorB, bb];
    const primary = multiplesRow({ systemId: '07346+3153-BaBb', comp: 'Ba', orbitRole: 'primary' });
    const secondary = multiplesRow({
      systemId: '07346+3153-BaBb', comp: 'Bb', sepArcsec: 0, pDays: 2.9, tJd: 2440000, e: 0, aAU: 0.03, iRad: 1, omegaRad: 0, OmegaRad: 0, q: 0.9,
    });
    const slots = new ComponentSlots();
    slots.claimByPrimary('07346+3153', 'B', 1);
    slots.claimBySecondary('07346+3153', 'Bb', 2);
    const moved = reHomeInnerPairs([{ primary, secondaries: [secondary] }], slots, new MintedIds(), () => null, (i) => i === 2, (i) => stars[i]);
    expect(moved).toEqual([{ idx: 2, witness: 'orbit' }]);
    stars[2] = { ...bb, x: 15 };
    expect(reHomeInnerPairs([{ primary, secondaries: [secondary] }], slots, new MintedIds(), () => 1, (i) => i === 2, (i) => stars[i])).toEqual(moved);
    stars[2] = bb;
    expect(Math.hypot(bb.x - castorB.x, bb.y - castorB.y, bb.z - castorB.z) * AU_PER_PC).toBeCloseTo(0.03, 6);
    expect(bb.motion.x).toBe(castorB.motion.x);
    const bb2 = { ...bb, x: 15 };
    stars[2] = bb2;
    expect(reHomeInnerPairs([{ primary, secondaries: [secondary] }], slots, new MintedIds(), () => 3, () => true, (i) => stars[i])).toEqual([]);
    const held = { ...bb, x: 15 };
    stars[2] = held;
    expect(reHomeInnerPairs([{ primary, secondaries: [secondary] }], slots, new MintedIds(), () => null, () => false, (i) => stars[i])).toEqual([]);
    expect(held.x).toBe(15);
  });
});
