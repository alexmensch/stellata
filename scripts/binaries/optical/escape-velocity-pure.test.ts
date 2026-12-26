import { describe, expect, it } from 'vitest';
import { escapeVelocityKmS, properMotionMasyr, transverseVelocityKmS } from './escape-velocity-pure';

describe('escape and transverse velocity', () => {
  it('escapes 1 M☉ at 1 AU at ~42.1 km/s, and is null at zero separation', () => {
    expect(escapeVelocityKmS(1.0, 1.0)).toBeCloseTo(42.12, 1);
    expect(escapeVelocityKmS(1.0, 0.0)).toBeNull();
  });

  it('moves 100 mas/yr at 5.95 pc at ~2.82 km/s', () => {
    expect(transverseVelocityKmS(100.0, 5.95)).toBeCloseTo(2.82, 2);
    expect(properMotionMasyr(transverseVelocityKmS(100.0, 5.95), 5.95)).toBeCloseTo(100.0, 9);
  });
});
