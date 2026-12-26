import { describe, expect, it } from 'vitest';
import { movedApart } from './baseline-motion-pure';
import { sixtyOneCyg } from './evidence-fixture';

describe('movedApart (61 Cyg: 5.2″/yr over a century)', () => {
  const PM = { pmraMasyr: 4100.0, pmdecMasyr: -3200.0 };

  it('keeps static geometry, rejects drift tracking the slip, by ρ or by PA alone', () => {
    expect(movedApart(sixtyOneCyg(), PM)).toBe('physical');
    expect(movedApart(sixtyOneCyg({ rhoLast: 300.0 }), PM)).toBe('optical');
    expect(movedApart(sixtyOneCyg({ rhoFirst: 200.0, rhoLast: 200.0, thetaLast: 180.0 }), PM)).toBe('optical');
  });

  it('is silent between the floor and half the slip, for a slow primary, missing data, and a zero baseline', () => {
    expect(movedApart(sixtyOneCyg({ rhoLast: 105.0 }), PM)).toBe('silent');
    expect(movedApart(sixtyOneCyg({ rhoLast: 300.0 }), { pmraMasyr: 50.0, pmdecMasyr: 0.0 })).toBe('silent');
    expect(movedApart(sixtyOneCyg({ rhoFirst: null }), PM)).toBe('silent');
    expect(movedApart(sixtyOneCyg(), null)).toBe('silent');
    expect(movedApart(sixtyOneCyg({ dateFirst: 2000, dateLast: 2000, rhoLast: 300.0 }), PM)).toBe('silent');
  });
});
