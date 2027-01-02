import { describe, expect, it } from 'vitest';

import { multiplesRow } from '../catalog/companions/multiples-fixture';
import { inheritedFrom } from './multiples-record-pure';
import { pairsFromRows } from './pairs-pure';

describe('pairsFromRows', () => {
  it('joins a system’s primary and secondary, the elements from the primary', () => {
    const [p] = pairsFromRows([
      multiplesRow({ systemId: '03082+4057-Aa1,2', comp: 'Aa1', orbitRole: 'primary', hip: 14576, pDays: 2.87 }),
      multiplesRow({ systemId: '03082+4057-Aa1,2', comp: '2', orbitRole: 'secondary', gaiaSourceId: '9' }),
    ]);
    expect(p).toMatchObject({
      primaryComp: 'Aa1', secondaryComp: 'Aa2',
      primaryHip: 14576, secondaryGaia: '9', elements: { pDays: 2.87 },
    });
  });

  it('states the catalogue that first listed the pair, not its orbit\'s', () => {
    const row = { systemId: '00000+0000-AB', pairSource: 'msc', orbitVia: 'gaia_nss' } as const;
    const [p] = pairsFromRows([multiplesRow({ ...row, comp: 'A', orbitRole: 'primary' }), multiplesRow({ ...row, comp: 'B', orbitRole: 'secondary' })]);
    expect(p.source).toBe('msc');
  });

  it('drops a companion\'s identifiers copied from another star, and keeps a letter smear\'s (α Del Ab1,2; 18319-1908 AB)', () => {
    const ends = (systemId: string, comps: [string, string], origin: ReturnType<typeof inheritedFrom>) => {
      const ids = { gaiaSourceId: '7', gaiaOrigin: origin, hip: 101958, hipOrigin: origin };
      const [p] = pairsFromRows(comps.map((comp, i) => multiplesRow({ systemId, comp, orbitRole: i === 0 ? 'primary' : 'secondary', ...ids })));
      return [p.primaryGaia, p.primaryHip, p.secondaryGaia, p.secondaryHip];
    };
    expect(ends('20396+1555-Ab1,2', ['Ab1', '2'], inheritedFrom('A', 'blend'))).toEqual(['7', 101958, null, null]);
    expect(ends('18319-1908-AB', ['A', 'B'], inheritedFrom('Ba', 'letter'))).toEqual(['7', 101958, '7', 101958]);
  });

  it('throws on a system with two rows in one role', () => {
    const row = multiplesRow({ systemId: '00000+0000-AB', comp: 'A', orbitRole: 'primary' });
    expect(() => pairsFromRows([row, { ...row }])).toThrow(/two primary rows/);
  });

  it('skips standalone rows', () => {
    expect(pairsFromRows([multiplesRow({ systemId: '00000+0000-_C', comp: 'C', orbitRole: 'standalone' })])).toEqual([]);
  });

  it('throws on a system missing a side', () => {
    expect(() => pairsFromRows([multiplesRow({ systemId: '00000+0000-AB', comp: 'A', orbitRole: 'primary' })]))
      .toThrow(/no secondary row/);
    expect(() => pairsFromRows([multiplesRow({ systemId: '00000+0000-AB', comp: 'B', orbitRole: 'secondary' })]))
      .toThrow(/no primary row/);
  });

  it('throws on a system_id with no WDS id', () => {
    expect(() => pairsFromRows([
      multiplesRow({ systemId: 'NODASH', comp: 'A', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'NODASH', comp: 'B', orbitRole: 'secondary' }),
    ])).toThrow(/no WDS id/);
  });
});
