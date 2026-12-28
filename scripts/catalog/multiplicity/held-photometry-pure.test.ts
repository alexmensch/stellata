import { describe, expect, it } from 'vitest';

import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import { apparentMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import { heldPhotometry } from './held-photometry-pure';

describe('heldPhotometry', () => {
  const from = { pc: 100, av: 0.2 };
  const to = { pc: 250, av: 1.4 };
  const star = { absmag: 1, ci: 0.5, ciObserved: true };
  const held = heldPhotometry(star, from, to);

  it('keeps the V and B−V the catalogue measured', () => {
    expect(apparentMagnitude(held.absmag, to.pc) + to.av).toBeCloseTo(apparentMagnitude(star.absmag, from.pc) + from.av, 12);
    expect(held.ci + to.av / R_V).toBeCloseTo(star.ci + from.av / R_V, 12);
  });

  it('leaves a colour read off the spectral class alone', () => {
    expect(heldPhotometry({ ...star, ciObserved: false }, from, to).ci).toBe(0.5);
  });

  it('scales the radius by the light at fixed temperature', () => {
    expect(held.radiusFactor ** 2).toBeCloseTo(10 ** ((star.absmag - held.absmag) / 2.5), 12);
  });
});
