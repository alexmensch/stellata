import { describe, expect, it } from 'vitest';
import { SOL_PLANETS } from '../planet-system';
import { discRadiusKm, POLE_ON, polarRadiusRatio } from './spheroid-pure';

describe('discRadiusKm', () => {
  const saturn = SOL_PLANETS.find((p) => p.name === 'Saturn')!;

  it('is Saturn’s 57,240 km equator-on — the disc Mallama 2017 Eq. 4 defines its albedo against', () => {
    expect(Math.round(discRadiusKm(saturn, 0))).toBe(57240);
  });

  it('is the full equatorial radius pole-on, from either pole', () => {
    expect(discRadiusKm(saturn, POLE_ON)).toBe(saturn.radiusKm);
    expect(discRadiusKm(saturn, -POLE_ON)).toBe(saturn.radiusKm);
  });

  it('conserves the projected ellipse’s area at an intermediate latitude', () => {
    const sinB = Math.sin(Math.PI / 6);
    const q = polarRadiusRatio(saturn);
    const minorAxisKm = saturn.radiusKm * Math.hypot(sinB, q * Math.cos(Math.PI / 6));
    expect(discRadiusKm(saturn, sinB) ** 2).toBeCloseTo(saturn.radiusKm * minorAxisKm, 6);
  });

  it('is radiusKm from every latitude for a body with no published flattening', () => {
    expect(discRadiusKm({ radiusKm: 6052 }, 0)).toBe(6052);
    expect(discRadiusKm({ radiusKm: 6052 }, 0.6)).toBe(6052);
  });
});

describe('polarRadiusRatio', () => {
  it('is 1 for a body with no published flattening', () => {
    expect(polarRadiusRatio({})).toBe(1);
    expect(polarRadiusRatio({ flattening: undefined })).toBe(1);
  });

  it('carries the atmospheric bodies’ published flattening', () => {
    const of = (name: string) =>
      polarRadiusRatio(SOL_PLANETS.find((p) => p.name === name)!);
    expect(of('Earth')).toBeCloseTo(0.99665, 12);
    expect(of('Mars')).toBeCloseTo(0.99411, 12);
    // Venus and Titan are spherical, which is why the seam this ratio fixes
    // showed on exactly the other two atmospheric bodies.
    expect(of('Venus')).toBe(1);
  });

  it('is a large fraction of the shell, which is why f cannot be dropped', () => {
    // The approximation this replaces was "f is ≤ 0.6 % of the radius, so
    // ignore it". Against the SHELL, which is what the march resolves, it is
    // 21 % on Earth and 33 % on Mars.
    for (const [name, minShare] of [
      ['Earth', 0.2],
      ['Mars', 0.3],
    ] as const) {
      const body = SOL_PLANETS.find((p) => p.name === name)!;
      const shellR = body.atmosphere!.heightKm / body.radiusKm;
      expect((1 - polarRadiusRatio(body)) / shellR).toBeGreaterThan(minShare);
    }
  });
});
