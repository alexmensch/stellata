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
  it('keeps an edge whose synthetic key a secondary mints under, and drops one no row does', () => {
    const rows = [
      multiplesRow({ systemId: '15232+3017-AB', comp: 'A', orbitRole: 'primary' }),
      multiplesRow({ systemId: '15232+3017-AB', comp: 'B', orbitRole: 'secondary' }),
    ];
    const edges = new Map([[137108, 'synth-15232+3017-B'], [137107, 'synth-15232+3017-A'], [9, 'synth-00000+0000-B']]);
    expect([...bridgedCompanions(rows, edges)]).toEqual([[137108, 'synth-15232+3017-B']]);
  });
});
