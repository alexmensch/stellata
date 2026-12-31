import { describe, expect, it } from 'vitest';

import { pairCarriedAsOneStar, tycho2Cover } from './tycho2-cover-pure';

describe('the cover gate', () => {
  const reached = (...keys: string[]) => new Set(keys);

  it('passes a full cover', () => {
    expect(tycho2Cover(new Set(['1-2-1']), reached('1-2-1', '5-5-1')).kind).toBe('pass');
  });

  it('fails an unreached primary as a membership event', () => {
    const check = tycho2Cover(new Set(['1-2-1', '3-4-1']), reached('1-2-1'));
    expect(check.kind).toBe('fail');
    expect(check.kind === 'fail' && check.message).toMatch(/3-4-1.*membership event/);
  });

  it('admits a component whose pair entry Tycho-2 carries as one star, never a primary by its own entry', () => {
    expect(tycho2Cover(new Set(['1-2-1', '1-2-2']), reached('1-2-1')).kind).toBe('pass');
    expect(tycho2Cover(new Set(['3-4-2']), reached('1-2-1')).kind).toBe('fail');
    expect(pairCarriedAsOneStar('1-2-1', reached('1-2-1'))).toBe(false);
  });
});
