import { describe, expect, it } from 'vitest';

import { mscLookup, mscOrbit } from '../load/load-fixture';
import { mscPairKey } from '../load/msc-pure';
import { evidence } from '../multiples/stage6-fixture';
import { mscMassEvidence, resolveMassRatio } from './mass-ratio-pure';

const DEFAULT = 1 / 3;
const velocities = { k1Kms: 14.16, k2Kms: 15.39 };
const mscMasses = { priMsun: 0.36, secMsun: 0.3 };
const mags = { magPri: 5.1, magSec: 8.8 };
const systemType = { spect: 'G5V', via: 'athyg' } as const;

describe('resolveMassRatio', () => {
  it('takes each source in Q_VIA\'s order as the one ahead of it is withdrawn', () => {
    const own = evidence('G5V', 'K1V', { velocities, mscMasses, mags });
    const shared = { ...own, secondaryType: systemType };
    const via = (published: number | null, ev: typeof own, fallback: number | null = DEFAULT) => resolveMassRatio(published, ev, fallback).via;
    expect([
      via(0.4, own),
      via(null, own),
      via(null, { ...own, velocities: null }),
      via(null, { ...own, velocities: null, mscMasses: null }),
      via(null, { ...shared, velocities: null, mscMasses: null }),
      via(null, { ...shared, velocities: null, mscMasses: null, mags: { magPri: 5.1, magSec: null } }),
      via(null, evidence('G5V', '')),
      via(null, evidence('G5V', ''), null),
    ]).toEqual(['published', 'msc_velocities', 'msc_masses', 'spectral_types', 'magnitudes', 'system_type', 'default', 'none']);
  });

  it('reads the slower star as the heavier: 03396+1823 Ba,Bb at K1 / (K1 + K2)', () => {
    expect(resolveMassRatio(null, evidence('M1', '', { velocities }), null)).toEqual({ q: 14.16 / 29.55, via: 'msc_velocities' });
  });

  it('reads AB Dor Ba,Bb off the MSC\'s masses, its secondary untyped', () => {
    expect(resolveMassRatio(null, evidence('dM4e', '', { mscMasses }), null).q).toBeCloseTo(0.4545, 4);
  });

  it('reads both magnitudes at the pair\'s distance', () => {
    const at = (distPc: number | null) => resolveMassRatio(null, evidence('', '', { mags, distPc }), null);
    expect(at(10).q).toBeCloseTo(0.5 / (0.95 + 0.5), 9);
    expect(at(20).q).not.toBeCloseTo(at(10).q!, 3);
    expect(at(null)).toEqual({ q: null, via: 'none' });
  });

  it('reads Sirius (A1V + DA1.9), Procyon (F5IV-V + DQZ) and α Cen (G2V + K1V) off their own types', () => {
    const q = (a: string, b: string) => resolveMassRatio(null, evidence(a, b), null).q;
    expect(q('A1V', 'DA1.9')).toBeCloseTo(0.1875, 3);
    expect(q('F5IV-V', 'DQZ')).toBeCloseTo(0.2703, 4);
    // The tables' value, not the truth: Pourbaix 2016 (/data/papers/index.md#pourbaix2016) measures κ = 0.4617.
    expect(q('G2V', 'K1V')).toBeCloseTo(0.4318, 4);
  });

  it('gives no q when a type is missing or unparseable and nothing else answers', () => {
    for (const [a, b] of [['', 'K1V'], ['G2V', ''], ['G2V', 'L4']]) expect(resolveMassRatio(null, evidence(a, b), null).q).toBeNull();
  });
});

describe('mscMassEvidence', () => {
  const key = mscPairKey('10000+0000', 'Aa', 'Ab');
  const lookup = (rows: ReturnType<typeof mscOrbit>[]) =>
    mscLookup({ orbitsByPair: new Map([[key, { wdsId: '10000+0000', primary: 'Aa', secondary: 'Ab', rows }]]), pairMasses: new Map([[key, mscMasses]]) });

  it('takes the best edition that states both velocities, past a more complete one that states neither', () => {
    const later = { k1Kms: 2, k2Kms: 3 };
    const rows = [mscOrbit({ velocities }), mscOrbit({ velocities: later }), mscOrbit({ nodeDeg: 1, inclDeg: 2 })];
    expect(mscMassEvidence(lookup(rows), key)).toEqual({ velocities: later, mscMasses });
  });

  it('is empty for a pair the MSC does not list', () => {
    expect(mscMassEvidence(lookup([mscOrbit()]), mscPairKey('10000+0000', 'Ba', 'Bb'))).toEqual({ velocities: null, mscMasses: null });
  });
});
