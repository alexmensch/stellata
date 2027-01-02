import { describe, expect, it } from 'vitest';
import { inheritedFrom } from '../../binaries/multiples-record-pure';
import { multiplesRow } from './multiples-fixture';
import { bridgedCompanions, companionOwnGaiaSources } from './multiples-row';

describe('companionOwnGaiaSources', () => {
  it('takes a secondary\'s own source, never a primary\'s nor a blend it shares with its primary', () => {
    const rows = [
      multiplesRow({ systemId: 'X-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' }),
      multiplesRow({ systemId: 'X-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: '2' }),
      multiplesRow({ systemId: 'Y-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '3' }),
      multiplesRow({ systemId: 'Y-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: '3', gaiaOrigin: inheritedFrom('A', 'blend') }),
      multiplesRow({ systemId: 'Z-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: null }),
      multiplesRow({ systemId: 'S-_A', comp: 'A', orbitRole: 'standalone', gaiaSourceId: '4' }),
    ];
    expect([...companionOwnGaiaSources(rows)]).toEqual(['2']);
  });

  it('takes no compound secondary\'s source, which promotion never mints (23175+1652 BC)', () => {
    const rows = [
      multiplesRow({ systemId: 'X-A,BC', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' }),
      multiplesRow({ systemId: 'X-A,BC', comp: 'BC', orbitRole: 'secondary', gaiaSourceId: '2' }),
    ];
    expect([...companionOwnGaiaSources(rows)]).toEqual([]);
  });
});

describe('bridgedCompanions', () => {
  const rows = [
    multiplesRow({ systemId: '15232+3017-AB', comp: 'A', orbitRole: 'primary' }),
    multiplesRow({ systemId: '15232+3017-AB', comp: 'B', orbitRole: 'secondary' }),
    multiplesRow({ systemId: 'X-Aa1,2', comp: 'Aa1', orbitRole: 'primary' }),
    multiplesRow({ systemId: 'X-Aa1,2', comp: '2', orbitRole: 'secondary' }),
    multiplesRow({ systemId: 'Y-AB', comp: 'A', orbitRole: 'primary' }),
    multiplesRow({ systemId: 'Y-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: '2' }),
  ];
  const keyOf = bridgedCompanions(rows, new Map([[1, 'synth-15232+3017-B'], [2, 'synth-X-Aa2'], [3, 'synth-Y-B'], [4, 'synth-Z-B']]));

  it('gives the key promotion mints on, a letter WDS writes short included, and none for an HD no edge names', () => {
    expect([1, 2, 5].map(keyOf)).toEqual(['synth-15232+3017-B', 'synth-X-Aa2', undefined]);
  });

  it('throws on a component with an identifier of its own, and on a key no row composes', () => {
    expect(() => keyOf(3)).toThrow('names HD 3 as synth-Y-B');
    expect(() => keyOf(4)).toThrow('names HD 4 as synth-Z-B');
  });
});
