import { describe, expect, it } from 'vitest';
import { NO_MOTION } from '../../distance/velocity';
import { makeStar, moving } from '../../parse/star-fixture';
import { SystemicGroups } from './systemic-velocity';

describe('SystemicGroups', () => {
  it('gives a lone pair its q-weighted barycentric velocity', () => {
    const stars = [makeStar({ motion: moving(10) }), makeStar({ motion: moving(20) })];
    const groups = new SystemicGroups();
    groups.add('root', 0, 0, 1, 0.25);
    groups.reconcile((i) => stars[i]);
    expect(stars.map((s) => s.motion.velocity.x)).toEqual([12.5, 12.5]);
  });

  it('gives every member of a multi-pair root its anchor\'s velocity', () => {
    const stars = [makeStar({ motion: moving(1) }), makeStar({ motion: moving(2) }), makeStar({ motion: moving(3) }), makeStar({ motion: moving(4) })];
    const groups = new SystemicGroups();
    groups.add('root', null, 1, 2, 0.5);
    groups.add('root', 0, 1, 3, 0.5);
    groups.reconcile((i) => stars[i]);
    expect(stars.map((s) => s.motion.velocity.x)).toEqual([1, 1, 1, 1]);
  });

  it('leaves a member with no measured motion out of the blend, and gives it the mover\'s', () => {
    const stars = [makeStar({ motion: moving(10) }), makeStar({ motion: NO_MOTION })];
    const groups = new SystemicGroups();
    groups.add('root', 0, 0, 1, 0.25);
    groups.reconcile((i) => stars[i]);
    expect(stars.map((s) => [s.motion.velocity.x, s.motion.kind])).toEqual([[10, 'measured'], [10, 'measured']]);
  });

  it('reads a multi-pair root off its first moving member where the anchor has no motion', () => {
    const stars = [makeStar({ motion: NO_MOTION }), makeStar({ motion: NO_MOTION }), makeStar({ motion: moving(3) })];
    const groups = new SystemicGroups();
    groups.add('root', 0, 0, 1, 0.5);
    groups.add('root', 0, 0, 2, 0.5);
    groups.reconcile((i) => stars[i]);
    expect(stars.map((s) => s.motion.velocity.x)).toEqual([3, 3, 3]);
  });

  it('leaves a group none of whose members moves still', () => {
    const stars = [makeStar({ motion: NO_MOTION }), makeStar({ motion: NO_MOTION })];
    const groups = new SystemicGroups();
    groups.add('root', 0, 0, 1, 0.5);
    groups.reconcile((i) => stars[i]);
    expect(stars.map((s) => s.motion.kind)).toEqual(['unmeasured', 'unmeasured']);
  });
});
